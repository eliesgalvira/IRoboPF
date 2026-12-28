// @effect-diagnostics effect/strictEffectProvide:off
import { Effect } from "effect"
import { assert, describe, expect, it } from "@effect/vitest"

import { CatalogoNormativo } from "../lib/catalogo/catalogo-normativo"
import {
  discapacidad33a64,
  discapacidad65OMas,
  sinDiscapacidad,
} from "../lib/dominio/irpf/caso-fiscal-anual"
import { calcularDeduccionesAutonomicasPorHechos } from "../lib/dominio/irpf/deducciones-autonomicas-aplicadas"
import {
  type HechosCorte1,
  liquidarCorte1,
} from "../lib/dominio/irpf/liquidar-corte1"
import { DEVENGO_ORDINARIO } from "../lib/dominio/irpf/trabajo/traza-normativa"
import { contrastarSuite } from "./contraste/contrastar"
import { MOTOR_CORTE1 } from "./contraste/motor-corte1"
import { cargarSuites } from "./contraste/suites"

const catalogo = await Effect.runPromise(
  CatalogoNormativo.asEffect().pipe(Effect.provide(CatalogoNormativo.layer))
)

const liquidar = (hechos: HechosCorte1) =>
  liquidarCorte1(hechos).pipe(
    Effect.provideService(CatalogoNormativo, catalogo)
  )

const baseHechos = (
  cambios: Partial<HechosCorte1> &
    Pick<HechosCorte1, "ejercicio" | "residencia">
): HechosCorte1 => ({
  devengo: DEVENGO_ORDINARIO,
  contribuyente: { edad: 40, discapacidad: sinDiscapacidad },
  trabajo: null,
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
  ...cambios,
})

describe("deducciones autonómicas históricas desde hechos, territorio y vigencia", () => {
  it.effect(
    "N037 (Cantabria 2013): 100 € por cuidado de familiares con empate estatal aparte",
    () =>
      Effect.gen(function* () {
        const res = yield* liquidar(
          baseHechos({
            ejercicio: 2013,
            residencia: "cantabria",
            capitalInmobiliario: [
              {
                _tag: "Neto",
                rendimientoNetoCentimos: 9_500_000,
                irregularConReduccionCentimos: 0,
                obtenidoEnCeutaMelilla: false,
              },
            ],
            descendientes: [13, 9, 5, 2].map((edad) => ({
              edad,
              discapacidad: sinDiscapacidad,
              rentasAnualesExcluidasExentasCentimos: 0,
              rentasBrutasAnualesCentimos: 0,
              presentaDeclaracionConRentasSuperioresA1800: false,
              titulares: 2,
              convive: true,
              fallecidoEnElEjercicio: false,
              adopcionOAcogimiento: null,
              fechaNacimiento: null,
            })),
          })
        )
        expect(res.deduccionesAutonomicas.derechoTotalCentimos).toBe(10_000)
        expect(res.deduccionesAutonomicas.aplicadoEnCuotaCentimos).toBe(10_000)
        expect(res.deduccionesAutonomicas.noAplicadoCentimos).toBe(0)
        expect(res.deduccionesAutonomicas.provisional).toBe(false)
        expect(res.cuotaIntegra.estatal.centimos).toBe(1_815_022)
        expect(res.cuotaIntegra.autonomico.centimos).toBe(1_573_818)
        expect(res.cuotaLiquida.estatal.centimos).toBe(1_815_022)
        expect(res.cuotaLiquida.autonomico.centimos).toBe(1_563_818)
        expect(res.cuotaLiquidaTotalCentimos).toBe(3_378_840)
        expect(
          res.empates.some(
            (e) => e.etapa === "cuota-general" && e.gravamen === "estatal"
          )
        ).toBe(true)
      })
  )

  it.effect(
    "N108 (Canarias 2022): derecho de 225 €, aplicados 171,25 € y cuota líquida autonómica 0 €",
    () =>
      Effect.gen(function* () {
        const res = yield* liquidar(
          baseHechos({
            ejercicio: 2022,
            residencia: "canarias",
            trabajo: {
              rendimientoIntegroCentimos: 250_000,
              gastos: {
                cotizacionesSeguridadSocialCentimos: 0,
                derechosPasivosCentimos: 0,
                colegiosHuerfanosCentimos: 0,
                cuotasSindicalesCentimos: 0,
                colegioProfesionalObligatorioCentimos: 0,
                defensaJuridicaCentimos: 0,
              },
              movilidadGeografica: { _tag: "SinMovilidad" },
              discapacidadTrabajadorActivo: sinDiscapacidad,
              atribucionIncrementos: { _tag: "TodoElTrabajo" },
              prolongacionActividadLaboral: false,
              irregularConReduccionCentimos: 0,
              obtenidoEnCeutaMelilla: false,
            },
            capitalInmobiliario: [
              {
                _tag: "Neto",
                rendimientoNetoCentimos: 30_000,
                irregularConReduccionCentimos: 0,
                obtenidoEnCeutaMelilla: false,
              },
            ],
            capitalMobiliario: [
              {
                rendimientoIntegroCentimos: 650_000,
                gastosDeduciblesCentimos: 0,
                origen: { _tag: "CesionCapitales", entidadVinculada: false },
                obtenidoEnCeutaMelilla: false,
              },
            ],
          })
        )
        expect(res.deduccionesAutonomicas.derechoTotalCentimos).toBe(22_500)
        expect(res.deduccionesAutonomicas.aplicadoEnCuotaCentimos).toBe(17_125)
        expect(res.deduccionesAutonomicas.noAplicadoCentimos).toBe(5_375)
        expect(res.cuotaIntegra.estatal.centimos).toBe(17_125)
        expect(res.cuotaIntegra.autonomico.centimos).toBe(17_125)
        expect(res.cuotaLiquida.estatal.centimos).toBe(17_125)
        expect(res.cuotaLiquida.autonomico.centimos).toBe(0)
        expect(res.cuotaLiquidaTotalCentimos).toBe(17_125)
        const tramo771 = res.deduccionesEstatales.autonomica.tramos[0]
        assert(tramo771 !== undefined)
        expect(tramo771.deducibleCentimos).toBe(22_500)
        expect(tramo771.aplicadoCentimos).toBe(17_125)
        expect(tramo771.noAplicadoCentimos).toBe(5_375)
      })
  )

  it.effect(
    "N142 (Madrid 2026): 515,50 € por cuidado de ascendientes con ejercicio provisional",
    () =>
      Effect.gen(function* () {
        const res = yield* liquidar(
          baseHechos({
            ejercicio: 2026,
            residencia: "madrid",
            capitalInmobiliario: [
              {
                _tag: "Neto",
                rendimientoNetoCentimos: 9_500_000,
                irregularConReduccionCentimos: 0,
                obtenidoEnCeutaMelilla: false,
              },
            ],
            ascendientes: [
              {
                edad: 67,
                discapacidad: discapacidad33a64({
                  necesitaAyudaOMovilidadReducida: true,
                }),
                rentasAnualesExcluidasExentasCentimos: 0,
                presentaDeclaracionConRentasSuperioresA1800: false,
                titulares: 1,
                diasConvivencia: 365,
                fallecimiento: null,
              },
            ],
          })
        )
        expect(res.deduccionesAutonomicas.derechoTotalCentimos).toBe(51_550)
        expect(res.deduccionesAutonomicas.aplicadoEnCuotaCentimos).toBe(51_550)
        expect(res.deduccionesAutonomicas.provisional).toBe(true)
        expect(res.cuotaIntegra.estatal.centimos).toBe(1_561_300)
        expect(res.cuotaIntegra.autonomico.centimos).toBe(1_421_092)
        expect(res.cuotaLiquida.estatal.centimos).toBe(1_561_300)
        expect(res.cuotaLiquida.autonomico.centimos).toBe(1_369_542)
        expect(res.cuotaLiquidaTotalCentimos).toBe(2_930_842)
      })
  )

  it("respeta tramos, requisitos, prorrateo y vigencias en frontera", () => {
    // Canarias 2022: 20.000 € pasa al tramo de 175 €; 25.000 € a 125 €; 30.000 € a 0 €.
    const canarias = (biGeneral: number) =>
      calcularDeduccionesAutonomicasPorHechos({
        ejercicio: 2022,
        residencia: "canarias",
        baseImponibleGeneralCentimos: biGeneral,
        baseImponibleAhorroCentimos: 0,
        descendientes: [],
        ascendientes: [],
        exclusionesMinimos: [],
        cuotaIntegraAutonomicaCentimos: 500_000,
        ejercicioProvisional: false,
      }).derechoTotalCentimos
    expect(canarias(1_999_999)).toBe(22_500)
    expect(canarias(2_000_000)).toBe(17_500)
    expect(canarias(2_500_000)).toBe(12_500)
    expect(canarias(3_000_000)).toBe(0)

    // Madrid art. 7 bis: prorrateo exacto entre dos titulares (515,50 / 2 = 257,75 €) y sin efecto en 2022.
    const madridProrrateo = calcularDeduccionesAutonomicasPorHechos({
      ejercicio: 2025,
      residencia: "madrid",
      baseImponibleGeneralCentimos: 4_000_000,
      baseImponibleAhorroCentimos: 0,
      descendientes: [],
      ascendientes: [
        {
          edad: 70,
          discapacidad: sinDiscapacidad,
          rentasAnualesExcluidasExentasCentimos: 0,
          presentaDeclaracionConRentasSuperioresA1800: false,
          titulares: 2,
          diasConvivencia: 365,
          fallecimiento: null,
        },
      ],
      exclusionesMinimos: [],
      cuotaIntegraAutonomicaCentimos: 500_000,
      ejercicioProvisional: false,
    })
    expect(madridProrrateo.derechoTotalCentimos).toBe(25_775)

    // Cantabria 2013: descendiente con rentas > 6.000 € queda excluido.
    const cantabriaExcluido = calcularDeduccionesAutonomicasPorHechos({
      ejercicio: 2013,
      residencia: "cantabria",
      baseImponibleGeneralCentimos: 4_000_000,
      baseImponibleAhorroCentimos: 0,
      descendientes: [
        {
          edad: 2,
          discapacidad: sinDiscapacidad,
          rentasAnualesExcluidasExentasCentimos: 600_001,
          presentaDeclaracionConRentasSuperioresA1800: false,
          titulares: 1,
          convive: true,
          fallecidoEnElEjercicio: false,
          adopcionOAcogimiento: null,
          fechaNacimiento: null,
        },
      ],
      ascendientes: [],
      exclusionesMinimos: [],
      cuotaIntegraAutonomicaCentimos: 500_000,
      ejercicioProvisional: false,
    })
    expect(cantabriaExcluido.derechoTotalCentimos).toBe(0)

    // Cantabria 2013 (art. 2.2.a): descendiente de 10 años con ≥ 65 % discapacidad y 100 días → 0 € (> 183 días).
    const cantabriaDiscapacidad100Dias = calcularDeduccionesAutonomicasPorHechos({
      ejercicio: 2013,
      residencia: "cantabria",
      baseImponibleGeneralCentimos: 4_000_000,
      baseImponibleAhorroCentimos: 0,
      descendientes: [
        {
          edad: 10,
          discapacidad: discapacidad65OMas,
          rentasAnualesExcluidasExentasCentimos: 0,
          presentaDeclaracionConRentasSuperioresA1800: false,
          titulares: 1,
          convive: true,
          diasConvivencia: 100,
          fallecidoEnElEjercicio: false,
          adopcionOAcogimiento: null,
          fechaNacimiento: null,
        },
      ],
      ascendientes: [],
      exclusionesMinimos: [],
      cuotaIntegraAutonomicaCentimos: 500_000,
      ejercicioProvisional: false,
    })
    expect(cantabriaDiscapacidad100Dias.derechoTotalCentimos).toBe(0)

    const cantabriaDiscapacidad184Dias = calcularDeduccionesAutonomicasPorHechos({
      ejercicio: 2013,
      residencia: "cantabria",
      baseImponibleGeneralCentimos: 4_000_000,
      baseImponibleAhorroCentimos: 0,
      descendientes: [
        {
          edad: 10,
          discapacidad: discapacidad65OMas,
          rentasAnualesExcluidasExentasCentimos: 0,
          rentasBrutasAnualesCentimos: 0,
          presentaDeclaracionConRentasSuperioresA1800: false,
          titulares: 1,
          convive: true,
          diasConvivencia: 184,
          fallecidoEnElEjercicio: false,
          adopcionOAcogimiento: null,
          fechaNacimiento: null,
        },
      ],
      ascendientes: [],
      exclusionesMinimos: [],
      cuotaIntegraAutonomicaCentimos: 500_000,
      ejercicioProvisional: false,
    })
    expect(cantabriaDiscapacidad184Dias.derechoTotalCentimos).toBe(10_000)

    // Regresión Cantabria 2013 convivencia (DL 62/2008 art. 2.2.a): calendario efectivo de 100 días
    // combinado con diasConvivencia: 184 es contradictorio → nunca concede 100 € (0 € en fallo cerrado).
    const cantabriaConvivenciaContradictoria =
      calcularDeduccionesAutonomicasPorHechos({
        ejercicio: 2013,
        residencia: "cantabria",
        baseImponibleGeneralCentimos: 4_000_000,
        baseImponibleAhorroCentimos: 0,
        descendientes: [
          {
            edad: 10,
            discapacidad: discapacidad65OMas,
            rentasAnualesExcluidasExentasCentimos: 0,
            rentasBrutasAnualesCentimos: 0,
            presentaDeclaracionConRentasSuperioresA1800: false,
            titulares: 1,
            convive: true,
            diasConvivencia: 184,
            periodosConvivencia: [
              {
                desde: "2013-01-01",
                hasta: "2013-04-10", // 100 días exactos
              },
            ],
            fallecidoEnElEjercicio: false,
            adopcionOAcogimiento: null,
            fechaNacimiento: null,
          },
        ],
        ascendientes: [],
        exclusionesMinimos: [],
        cuotaIntegraAutonomicaCentimos: 500_000,
        ejercicioProvisional: false,
      })
    expect(cantabriaConvivenciaContradictoria.derechoTotalCentimos).toBe(0)

    // Regresión Cantabria 2013 renta bruta (DL 62/2008 art. 2.2.b): con renta neta 0, omitir
    // rentasBrutasAnualesCentimos NO acredita <= 6.000 € brutos (6.200 € brutos − 6.200 € gastos = 0 netos) → 0 €.
    const cantabriaSinRentaBruta = calcularDeduccionesAutonomicasPorHechos({
      ejercicio: 2013,
      residencia: "cantabria",
      baseImponibleGeneralCentimos: 4_000_000,
      baseImponibleAhorroCentimos: 0,
      descendientes: [
        {
          edad: 2,
          discapacidad: sinDiscapacidad,
          rentasAnualesExcluidasExentasCentimos: 0,
          presentaDeclaracionConRentasSuperioresA1800: false,
          titulares: 1,
          convive: true,
          fallecidoEnElEjercicio: false,
          adopcionOAcogimiento: null,
          fechaNacimiento: null,
        },
      ],
      ascendientes: [],
      exclusionesMinimos: [],
      cuotaIntegraAutonomicaCentimos: 500_000,
      ejercicioProvisional: false,
    })
    expect(cantabriaSinRentaBruta.derechoTotalCentimos).toBe(0)

    // Cantabria 2013 (art. 2.2.b): ascendiente de 75 años con 6.200 € brutos y 5.800 € netos → 0 €.
    const cantabriaRentaBrutaExcedida = calcularDeduccionesAutonomicasPorHechos({
      ejercicio: 2013,
      residencia: "cantabria",
      baseImponibleGeneralCentimos: 4_000_000,
      baseImponibleAhorroCentimos: 0,
      descendientes: [],
      ascendientes: [
        {
          edad: 75,
          discapacidad: sinDiscapacidad,
          rentasAnualesExcluidasExentasCentimos: 580_000,
          rentasBrutasAnualesCentimos: 620_000,
          presentaDeclaracionConRentasSuperioresA1800: false,
          titulares: 1,
          diasConvivencia: 365,
          fallecimiento: null,
        },
      ],
      exclusionesMinimos: [],
      cuotaIntegraAutonomicaCentimos: 500_000,
      ejercicioProvisional: false,
    })
    expect(cantabriaRentaBrutaExcedida.derechoTotalCentimos).toBe(0)

    const cantabriaRentaBrutaOk = calcularDeduccionesAutonomicasPorHechos({
      ejercicio: 2013,
      residencia: "cantabria",
      baseImponibleGeneralCentimos: 4_000_000,
      baseImponibleAhorroCentimos: 0,
      descendientes: [],
      ascendientes: [
        {
          edad: 75,
          discapacidad: sinDiscapacidad,
          rentasAnualesExcluidasExentasCentimos: 580_000,
          rentasBrutasAnualesCentimos: 590_000,
          presentaDeclaracionConRentasSuperioresA1800: false,
          titulares: 1,
          diasConvivencia: 365,
          fallecimiento: null,
        },
      ],
      exclusionesMinimos: [],
      cuotaIntegraAutonomicaCentimos: 500_000,
      ejercicioProvisional: false,
    })
    expect(cantabriaRentaBrutaOk.derechoTotalCentimos).toBe(10_000)
  })

  it.effect(
    "impide duplicar deducciones autonómicas al coexistir Madrid 2026 art. 7 bis con ajenas.autonomicasCentimos (nunca 1.031 €)",
    () =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(
          liquidar(
            baseHechos({
              ejercicio: 2026,
              residencia: "madrid",
              capitalInmobiliario: [
                {
                  _tag: "Neto",
                  rendimientoNetoCentimos: 9_500_000,
                  irregularConReduccionCentimos: 0,
                  obtenidoEnCeutaMelilla: false,
                },
              ],
              ascendientes: [
                {
                  edad: 67,
                  discapacidad: discapacidad33a64({
                    necesitaAyudaOMovilidadReducida: true,
                  }),
                  rentasAnualesExcluidasExentasCentimos: 0,
                  presentaDeclaracionConRentasSuperioresA1800: false,
                  titulares: 1,
                  diasConvivencia: 365,
                  fallecimiento: null,
                },
              ],
              deduccionesEstatales: {
                ajenas: {
                  articulo68EstatalCentimos: 0,
                  articulo68AutonomicaCentimos: 0,
                  autonomicasCentimos: 51_550,
                },
              },
            })
          )
        )
        assert(error._tag === "LiquidacionCorte1NoDeterminada")
        expect(error.etapa).toBe("deducciones-estatales")
        expect(error.motivo).toBe("HechosContradictorios")
      })
  )

  it.effect(
    "Cantabria 2013: liquidarCorte1 rechaza contradicción entre periodosConvivencia (100 días) y diasConvivencia (184)",
    () =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(
          liquidar(
            baseHechos({
              ejercicio: 2013,
              residencia: "cantabria",
              capitalInmobiliario: [
                {
                  _tag: "Neto",
                  rendimientoNetoCentimos: 4_000_000,
                  irregularConReduccionCentimos: 0,
                  obtenidoEnCeutaMelilla: false,
                },
              ],
              descendientes: [
                {
                  edad: 10,
                  discapacidad: discapacidad65OMas,
                  rentasAnualesExcluidasExentasCentimos: 0,
                  rentasBrutasAnualesCentimos: 0,
                  presentaDeclaracionConRentasSuperioresA1800: false,
                  titulares: 1,
                  convive: true,
                  diasConvivencia: 184,
                  periodosConvivencia: [
                    {
                      desde: "2013-01-01",
                      hasta: "2013-04-10",
                    },
                  ],
                  fallecidoEnElEjercicio: false,
                  adopcionOAcogimiento: null,
                  fechaNacimiento: null,
                },
              ],
            })
          )
        )
        assert(error._tag === "LiquidacionCorte1NoDeterminada")
        expect(error.motivo).toBe("HechosContradictorios")
      })
  )

  it("elimina las tres discrepancias del banco normativo completo (N037, N108, N142)", () => {
    const suite = cargarSuites().find(
      (s) => s.suite.nombre === "banco-normativo-2026-11-29"
    )!.suite
    const resultados = contrastarSuite(suite, MOTOR_CORTE1)
    expect(resultados.filter((r) => r.veredicto === "discrepa")).toEqual([])
    const porId = new Map(resultados.map((r) => [r.id, r]))
    expect(porId.get("N037")?.veredicto).toBe("empate_pendiente")
    expect(porId.get("N108")?.veredicto).toBe("coincide")
    expect(porId.get("N142")?.veredicto).toBe("coincide")
  })
})
