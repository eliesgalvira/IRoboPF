import { Effect } from "effect"
import { describe, expect, it } from "@effect/vitest"

import type { AnioFiscal } from "../../../normativa/anio-fiscal"
import { calcularBasesIrpf, type EntradaBasesIrpf } from "../calcular-bases"
import { sinPartidasPendientesCompensacion } from "../integracion-compensacion"

const entradaVacia = (anio: AnioFiscal): EntradaBasesIrpf => ({
  anio,
  tributacion: { _tag: "Individual" },
  rendimientosTrabajo: [],
  capitalMobiliario: [],
  capitalInmobiliario: [],
  inmueblesConImputacion: [],
  actividades: [],
  gananciasPatrimoniales: [],
  previsionSocial: {},
  pendientes: {
    compensacion: sinPartidasPendientesCompensacion,
    basesLiquidablesGeneralesNegativas: [],
  },
})

const casoCompleto2025: EntradaBasesIrpf = {
  ...entradaVacia(2025),
  rendimientosTrabajo: [
    {
      titular: "declarante",
      rendimientoNetoCentimos: 3_600_000,
      rendimientoNetoReducidoCentimos: 3_600_000,
    },
  ],
  capitalMobiliario: [
    {
      id: "cuenta",
      clase: "cesion-capitales-propios",
      rendimientoIntegroCentimos: 90_000,
      gastosDeduciblesCentimos: 0,
    },
  ],
  capitalInmobiliario: [
    {
      id: "piso",
      rendimientoIntegroCentimos: 960_000,
      interesesYGastosFinanciacionCentimos: 120_000,
      reparacionYConservacionCentimos: 30_000,
      otrosGastosDeduciblesCentimos: 90_000,
      elementosAmortizables: [{ baseAmortizacionCentimos: 6_000_000 }],
      uso: { _tag: "Vivienda", contrato: { fechaCelebracion: "2022-09-01" } },
    },
  ],
  inmueblesConImputacion: [
    {
      id: "apartamento",
      valor: {
        _tag: "ValorCatastral",
        valorCatastralCentimos: 5_000_000,
        revision: { _tag: "RevisionColectiva", anioEntradaEnVigor: 2009 },
      },
    },
  ],
  actividades: [
    {
      id: "diseno",
      ingresosIntegrosCentimos: 1_500_000,
      gastosDeduciblesCentimos: 500_000,
    },
  ],
  gananciasPatrimoniales: [
    {
      id: "fondo",
      importeCentimos: 400_000,
      origen: {
        _tag: "Transmision",
        fechaAdquisicion: "2019-05-01",
        fechaTransmision: "2025-06-01",
      },
    },
    {
      id: "premio",
      importeCentimos: 50_000,
      origen: { _tag: "NoTransmision" },
    },
  ],
  previsionSocial: { declarante: { aportacionesPropiasCentimos: 150_000 } },
}

describe("calcularBasesIrpf", () => {
  it.effect(
    "calcula las bases de un caso completo de 2025 con traza verificable por paso",
    () =>
      Effect.gen(function* () {
        const resultado = yield* calcularBasesIrpf(casoCompleto2025)

        // Piso: 9.600 − 1.500 − 900 − 1.800 (3 % de 60.000) = 5.400; reducción 60 % → 2.160.
        expect(resultado.rentaGeneral).toEqual({
          trabajoCentimos: 3_600_000,
          capitalMobiliarioCentimos: 0,
          capitalInmobiliarioCentimos: 216_000,
          imputacionRentasInmobiliariasCentimos: 100_000,
          actividadesEconomicasCentimos: 950_000,
          saldoRendimientosEImputacionesCentimos: 4_866_000,
          saldoGananciasPatrimonialesCentimos: 50_000,
        })
        expect(resultado.rentaAhorro).toEqual({
          saldoCapitalMobiliarioCentimos: 90_000,
          saldoGananciasPatrimonialesCentimos: 400_000,
        })
        expect(resultado.baseImponibleGeneralCentimos).toBe(4_916_000)
        expect(resultado.baseImponibleAhorroCentimos).toBe(490_000)
        expect(resultado.baseLiquidableGeneralCentimos).toBe(4_766_000)
        expect(resultado.baseLiquidableGeneralSometidaAGravamenCentimos).toBe(
          4_766_000
        )
        expect(resultado.baseLiquidableAhorroCentimos).toBe(490_000)

        expect(resultado.traza.length).toBeGreaterThan(8)
        for (const paso of resultado.traza) {
          expect(paso.referencias.length).toBeGreaterThan(0)
          expect(
            paso.referencias.every((referencia) =>
              referencia.norma.startsWith("BOE-A-")
            )
          ).toBe(true)
          if (paso.verificacion.estado === "pendiente_verificacion") {
            expect(paso.verificacion.motivos.length).toBeGreaterThan(0)
          }
        }
        expect(
          resultado.traza.map((paso) => paso.verificacion.estado)
        ).not.toContain("pendiente_verificacion")
      })
  )

  it.effect(
    "en 2026 todos los pasos quedan pendientes por ejercicio no devengado",
    () =>
      Effect.gen(function* () {
        const resultado = yield* calcularBasesIrpf({
          ...casoCompleto2025,
          anio: 2026,
        })
        expect(
          resultado.traza.every(
            (paso) => paso.verificacion.estado === "pendiente_verificacion"
          )
        ).toBe(true)
      })
  )

  it.effect(
    "encadena 2014 → 2015: las pérdidas generales de transmisiones a corto pasan al ahorro",
    () =>
      Effect.gen(function* () {
        const ejercicio2014 = yield* calcularBasesIrpf({
          ...entradaVacia(2014),
          gananciasPatrimoniales: [
            {
              id: "acciones-corto",
              importeCentimos: -600_000,
              origen: {
                _tag: "Transmision",
                fechaAdquisicion: "2014-01-15",
                fechaTransmision: "2014-07-15",
              },
            },
          ],
        })
        expect(ejercicio2014.baseImponibleGeneralCentimos).toBe(0)
        expect(
          ejercicio2014.pendientesSiguienteEjercicio.compensacion
            .perdidasGeneral
        ).toEqual([
          {
            anioOrigen: 2014,
            importeCentimos: 600_000,
            derivadaDeTransmisiones: true,
          },
        ])

        const ejercicio2015 = yield* calcularBasesIrpf({
          ...entradaVacia(2015),
          rendimientosTrabajo: [
            {
              titular: "declarante",
              rendimientoNetoCentimos: 2_000_000,
              rendimientoNetoReducidoCentimos: 2_000_000,
            },
          ],
          gananciasPatrimoniales: [
            {
              id: "fondo",
              importeCentimos: 1_000_000,
              origen: { _tag: "Transmision" },
            },
          ],
          pendientes: ejercicio2014.pendientesSiguienteEjercicio,
        })
        expect(ejercicio2015.baseImponibleGeneralCentimos).toBe(2_000_000)
        expect(ejercicio2015.baseImponibleAhorroCentimos).toBe(400_000)
        expect(ejercicio2015.pendientesSiguienteEjercicio.compensacion).toEqual(
          sinPartidasPendientesCompensacion
        )
      })
  )

  it.effect(
    "propaga como error tipado un caso reconocido pero no modelado",
    () =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(
          calcularBasesIrpf({
            ...entradaVacia(2013),
            gananciasPatrimoniales: [
              {
                id: "sin-fechas",
                importeCentimos: 100_000,
                origen: { _tag: "Transmision" },
              },
            ],
          })
        )
        expect(error._tag).toBe("BaseImponibleNoSoportada")
        expect(error.precepto).toContain("46.b")

        const conyugeEnIndividual = yield* Effect.flip(
          calcularBasesIrpf({
            ...entradaVacia(2025),
            previsionSocial: {
              conyuge: { aportacionesPropiasCentimos: 100_000 },
            },
          })
        )
        expect(conyugeEnIndividual.precepto).toBe("arts. 82 y 84 LIRPF")
      })
  )
})

describe("calcularBasesIrpf: regresiones de la auditoría fiscal", () => {
  const local = (rendimientoIntegroCentimos: number, reparacion: number) => ({
    id: "local",
    rendimientoIntegroCentimos,
    interesesYGastosFinanciacionCentimos: 0,
    reparacionYConservacionCentimos: reparacion,
    otrosGastosDeduciblesCentimos: 0,
    uso: { _tag: "OtroUso" as const },
  })
  const trabajo = (rendimiento: number) => [
    {
      titular: "declarante" as const,
      rendimientoNetoCentimos: rendimiento,
      rendimientoNetoReducidoCentimos: rendimiento,
    },
  ]

  it.effect(
    "arts. 23.1.a.1.º y 52.2: la salida de un año como entrada del siguiente aplica los excesos de reparación y de previsión social una sola vez",
    () =>
      Effect.gen(function* () {
        // 2024: reparación de 1.500 con 1.000 de íntegro (exceso 500); 1.300
        // aportados con límite del 30 % de 2.000 (exceso 700).
        const ejercicio2024 = yield* calcularBasesIrpf({
          ...entradaVacia(2024),
          rendimientosTrabajo: trabajo(200_000),
          capitalInmobiliario: [local(100_000, 150_000)],
          previsionSocial: {
            declarante: { aportacionesPropiasCentimos: 130_000 },
          },
        })
        const pendientes = ejercicio2024.pendientesSiguienteEjercicio
        expect(pendientes.excesosGastosInmobiliario).toEqual({
          local: [{ anioOrigen: 2024, importeCentimos: 50_000 }],
        })
        expect(pendientes.excesosPrevisionSocial).toEqual({
          declarante: [{ anioOrigen: 2024, importeCentimos: 70_000 }],
        })

        const ejercicio2025 = yield* calcularBasesIrpf({
          ...entradaVacia(2025),
          rendimientosTrabajo: trabajo(3_000_000),
          capitalInmobiliario: [local(500_000, 0)],
          pendientes,
        })
        const inmueble = ejercicio2025.detalle.capitalInmobiliario.inmuebles[0]
        expect(inmueble?.gastosFinanciacionYConservacionAplicadosCentimos).toBe(
          50_000
        )
        expect(ejercicio2025.rentaGeneral.capitalInmobiliarioCentimos).toBe(
          450_000
        )
        expect(ejercicio2025.reducciones).toContainEqual({
          reduccion: "prevision-social",
          aplicadaEnGeneralCentimos: 70_000,
          aplicadaEnAhorroCentimos: 0,
        })
        expect(
          ejercicio2025.pendientesSiguienteEjercicio.excesosGastosInmobiliario
        ).toEqual({ local: [] })
        expect(
          ejercicio2025.pendientesSiguienteEjercicio.excesosPrevisionSocial
        ).toEqual({ declarante: [] })

        // Los mismos excesos también dentro del inmueble se aplicarían dos veces.
        const duplicado = yield* Effect.flip(
          calcularBasesIrpf({
            ...entradaVacia(2025),
            capitalInmobiliario: [
              {
                ...local(500_000, 0),
                excesosPendientes: [
                  { anioOrigen: 2024, importeCentimos: 50_000 },
                ],
              },
            ],
            pendientes,
          })
        )
        expect(duplicado._tag).toBe("BaseImponibleNoSoportada")
      })
  )

  it.effect(
    "art. 23.1.a.1.º: dos inmuebles con el mismo id no descuentan dos veces el mismo exceso pendiente",
    () =>
      Effect.gen(function* () {
        const pendientes: EntradaBasesIrpf["pendientes"] = {
          ...entradaVacia(2025).pendientes,
          excesosGastosInmobiliario: {
            local: [{ anioOrigen: 2024, importeCentimos: 50_000 }],
          },
        }
        // Con el id repetido, cada entrada aplicaría los 500 pendientes:
        // 450.000 + 450.000 = 900.000 en lugar de un único descuento.
        const error = yield* Effect.flip(
          calcularBasesIrpf({
            ...entradaVacia(2025),
            rendimientosTrabajo: trabajo(3_000_000),
            capitalInmobiliario: [local(500_000, 0), local(500_000, 0)],
            pendientes,
          })
        )
        expect(error._tag).toBe("BaseImponibleNoSoportada")
        expect(error.precepto).toBe("art. 23.1.a).1.º y art. 52.2 LIRPF")
      })
  )

  it.effect(
    "art. 82.1.2.ª: la unidad monoparental no admite rentas de un cónyuge",
    () =>
      Effect.gen(function* () {
        const error = yield* Effect.flip(
          calcularBasesIrpf({
            ...entradaVacia(2025),
            tributacion: {
              _tag: "ConjuntaMonoparental",
              conviveConProgenitorDeAlgunHijo: false,
            },
            rendimientosTrabajo: [
              ...trabajo(1_500_000),
              {
                titular: "conyuge",
                rendimientoNetoCentimos: 2_000_000,
                rendimientoNetoReducidoCentimos: 2_000_000,
              },
            ],
          })
        )
        expect(error._tag).toBe("BaseImponibleNoSoportada")
        expect(error.precepto).toBe("art. 82.1.2.ª LIRPF")
      })
  )
})
