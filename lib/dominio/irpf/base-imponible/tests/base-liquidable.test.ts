import { Result } from "effect"
import { describe, expect, it } from "@effect/vitest"

import type { AnioFiscal } from "../../../normativa/anio-fiscal"
import {
  calcularBaseLiquidable,
  type EntradaBaseLiquidable,
} from "../base-liquidable"
import type { AportacionesPrevisionSocial } from "../prevision-social"

const entrada = (
  anio: AnioFiscal,
  datos: Partial<Omit<EntradaBaseLiquidable, "anio">> = {}
): EntradaBaseLiquidable => ({
  anio,
  tributacion: { _tag: "Individual" },
  baseImponibleGeneralCentimos: 0,
  baseImponibleAhorroCentimos: 0,
  rendimientosNetosTrabajoYActividades: { declarante: 0, conyuge: 0 },
  previsionSocial: {},
  basesLiquidablesGeneralesNegativasPendientes: [],
  ...datos,
})

const calcular = (datos: EntradaBaseLiquidable) =>
  Result.getOrThrow(calcularBaseLiquidable(datos))

const aportaciones = (
  datos: Partial<AportacionesPrevisionSocial>
): AportacionesPrevisionSocial => ({
  aportacionesPropiasCentimos: 0,
  ...datos,
})

describe("reducciones de la base imponible (arts. 50 a 55 y 84)", () => {
  it("tributación conjunta: 3.400 euros primero a la general y el remanente al ahorro", () => {
    const resultado = calcular(
      entrada(2025, {
        tributacion: { _tag: "ConjuntaBiparental" },
        baseImponibleGeneralCentimos: 200_000,
        baseImponibleAhorroCentimos: 500_000,
      })
    )
    expect(resultado.baseLiquidableGeneralCentimos).toBe(0)
    expect(resultado.baseLiquidableAhorroCentimos).toBe(360_000)
    expect(resultado.reducciones).toEqual([
      {
        reduccion: "tributacion-conjunta",
        aplicadaEnGeneralCentimos: 200_000,
        aplicadaEnAhorroCentimos: 140_000,
      },
    ])
  })

  it("monoparental: 2.150 euros salvo convivencia con el otro progenitor", () => {
    const base = (conviveConProgenitorDeAlgunHijo: boolean) =>
      calcular(
        entrada(2014, {
          tributacion: {
            _tag: "ConjuntaMonoparental",
            conviveConProgenitorDeAlgunHijo,
          },
          baseImponibleGeneralCentimos: 1_000_000,
        })
      ).baseLiquidableGeneralCentimos
    expect(base(false)).toBe(785_000)
    expect(base(true)).toBe(1_000_000)
  })

  it("2014: 30 % de los rendimientos con tope de 10.000 euros; 50 % y 12.500 euros si es mayor de 50 años", () => {
    const caso = (mayorDe50Anios: boolean) =>
      calcular(
        entrada(2014, {
          baseImponibleGeneralCentimos: 5_000_000,
          rendimientosNetosTrabajoYActividades: {
            declarante: 3_000_000,
            conyuge: 0,
          },
          previsionSocial: {
            declarante: aportaciones({
              aportacionesPropiasCentimos: 1_400_000,
              mayorDe50Anios,
            }),
          },
        })
      ).previsionSocial[0]
    expect(caso(true)?.reduccionCentimos).toBe(1_250_000)
    expect(caso(true)?.excesosPendientes).toEqual([])
    expect(caso(false)?.reduccionCentimos).toBe(900_000)
    expect(caso(false)?.excesosPendientes).toEqual([
      { anioOrigen: 2014, importeCentimos: 100_000 },
    ])
  })

  it("8.000 euros (2015-2020), 2.000 + 8.000 empresariales (2021), 1.500 + 8.500 (2022) y cuadro del trabajador (desde 2023)", () => {
    const reduccion = (
      anio: AnioFiscal,
      datos: Partial<AportacionesPrevisionSocial>
    ) =>
      calcular(
        entrada(anio, {
          baseImponibleGeneralCentimos: 10_000_000,
          rendimientosNetosTrabajoYActividades: {
            declarante: 10_000_000,
            conyuge: 0,
          },
          previsionSocial: { declarante: aportaciones(datos) },
        })
      ).previsionSocial[0]?.reduccionCentimos
    expect(reduccion(2015, { aportacionesPropiasCentimos: 1_200_000 })).toBe(
      800_000
    )
    expect(reduccion(2020, { aportacionesPropiasCentimos: 1_200_000 })).toBe(
      800_000
    )
    expect(
      reduccion(2021, {
        aportacionesPropiasCentimos: 300_000,
        instrumentosEmpleo: [
          {
            contribucionEmpresarialCentimos: 500_000,
            aportacionTrabajadorCentimos: 0,
          },
        ],
      })
    ).toBe(700_000)
    expect(
      reduccion(2022, {
        aportacionesPropiasCentimos: 300_000,
        instrumentosEmpleo: [
          {
            contribucionEmpresarialCentimos: 200_000,
            aportacionTrabajadorCentimos: 300_000,
          },
        ],
      })
    ).toBe(550_000)
    expect(
      reduccion(2023, {
        aportacionesPropiasCentimos: 150_000,
        instrumentosEmpleo: [
          {
            contribucionEmpresarialCentimos: 40_000,
            aportacionTrabajadorCentimos: 120_000,
            rendimientosIntegrosTrabajoEmpresaCentimos: 6_000_000,
          },
        ],
      })
    ).toBe(290_000)
    expect(
      reduccion(2023, {
        aportacionesPropiasCentimos: 150_000,
        instrumentosEmpleo: [
          {
            contribucionEmpresarialCentimos: 40_000,
            aportacionTrabajadorCentimos: 120_000,
            rendimientosIntegrosTrabajoEmpresaCentimos: 6_000_001,
          },
        ],
      })
    ).toBe(230_000)
    expect(
      reduccion(2024, {
        aportacionesPropiasCentimos: 200_000,
        aportacionesAutonomoPlanesEmpleoCentimos: 600_000,
      })
    ).toBe(575_000)
  })

  it("reduce primero los excesos de los cinco años anteriores y traslada lo que impide el límite porcentual", () => {
    const resultado = calcular(
      entrada(2024, {
        baseImponibleGeneralCentimos: 5_000_000,
        rendimientosNetosTrabajoYActividades: {
          declarante: 600_000,
          conyuge: 0,
        },
        previsionSocial: {
          declarante: aportaciones({
            aportacionesPropiasCentimos: 150_000,
            excesosPendientes: [
              { anioOrigen: 2018, importeCentimos: 90_000 },
              { anioOrigen: 2020, importeCentimos: 100_000 },
            ],
          }),
        },
      })
    ).previsionSocial[0]
    // Límite 30 % de 6.000 = 1.800: exceso de 2020 (1.000) y 800 del ejercicio.
    expect(resultado?.excesosAplicadosCentimos).toBe(100_000)
    expect(resultado?.aportacionesDelEjercicioAplicadasCentimos).toBe(80_000)
    expect(resultado?.excesosPendientes).toEqual([
      { anioOrigen: 2024, importeCentimos: 70_000 },
    ])
  })

  it("traslada lo no reducido por insuficiencia de base y no deja negativa la base liquidable", () => {
    const resultado = calcular(
      entrada(2019, {
        baseImponibleGeneralCentimos: 50_000,
        baseImponibleAhorroCentimos: 100_000,
        rendimientosNetosTrabajoYActividades: {
          declarante: 2_000_000,
          conyuge: 0,
        },
        previsionSocial: {
          declarante: aportaciones({ aportacionesPropiasCentimos: 150_000 }),
        },
      })
    )
    expect(resultado.baseLiquidableGeneralCentimos).toBe(0)
    expect(resultado.baseLiquidableAhorroCentimos).toBe(100_000)
    expect(resultado.previsionSocial[0]?.excesosPendientes).toEqual([
      {
        anioOrigen: 2019,
        importeCentimos: 100_000,
        procedencia: "aportacion-contribuyente",
      },
    ])
  })

  it("respeta el orden legal: conjunta, previsión social, pensiones compensatorias con remanente al ahorro", () => {
    const resultado = calcular(
      entrada(2025, {
        tributacion: { _tag: "ConjuntaBiparental" },
        baseImponibleGeneralCentimos: 500_000,
        baseImponibleAhorroCentimos: 300_000,
        rendimientosNetosTrabajoYActividades: {
          declarante: 500_000,
          conyuge: 0,
        },
        previsionSocial: {
          declarante: aportaciones({ aportacionesPropiasCentimos: 150_000 }),
        },
        pensionesCompensatoriasCentimos: 200_000,
      })
    )
    expect(
      resultado.reducciones.map((reduccion) => reduccion.reduccion)
    ).toEqual([
      "tributacion-conjunta",
      "prevision-social",
      "pensiones-compensatorias",
    ])
    expect(resultado.baseLiquidableGeneralCentimos).toBe(0)
    expect(resultado.baseLiquidableAhorroCentimos).toBe(110_000)
    expect(resultado.reducciones[2]).toEqual({
      reduccion: "pensiones-compensatorias",
      aplicadaEnGeneralCentimos: 10_000,
      aplicadaEnAhorroCentimos: 190_000,
    })
  })

  it("cuotas a partidos políticos: reducción de hasta 600 euros hasta 2014 y ninguna desde 2015", () => {
    const caso = (anio: AnioFiscal) =>
      calcular(
        entrada(anio, {
          baseImponibleGeneralCentimos: 1_000_000,
          cuotasPartidosPoliticosCentimos: 80_000,
        })
      ).baseLiquidableGeneralCentimos
    expect(caso(2014)).toBe(940_000)
    expect(caso(2015)).toBe(1_000_000)
  })

  it("compensa bases liquidables generales negativas de los cuatro años anteriores y genera la del ejercicio", () => {
    const positiva = calcular(
      entrada(2025, {
        baseImponibleGeneralCentimos: 500_000,
        basesLiquidablesGeneralesNegativasPendientes: [
          { anioOrigen: 2020, importeCentimos: 100_000 },
          { anioOrigen: 2021, importeCentimos: 300_000 },
        ],
      })
    )
    expect(positiva.baseLiquidableGeneralSometidaAGravamenCentimos).toBe(
      200_000
    )
    expect(positiva.basesLiquidablesGeneralesNegativasPendientes).toEqual([])
    const negativa = calcular(
      entrada(2016, {
        tributacion: { _tag: "ConjuntaBiparental" },
        baseImponibleGeneralCentimos: -200_000,
        baseImponibleAhorroCentimos: 500_000,
        rendimientosNetosTrabajoYActividades: {
          declarante: 1_000_000,
          conyuge: 0,
        },
        previsionSocial: {
          declarante: aportaciones({ aportacionesPropiasCentimos: 100_000 }),
        },
      })
    )
    expect(negativa.baseLiquidableGeneralCentimos).toBe(-200_000)
    expect(negativa.baseLiquidableAhorroCentimos).toBe(160_000)
    expect(negativa.basesLiquidablesGeneralesNegativasPendientes).toEqual([
      { anioOrigen: 2016, importeCentimos: 200_000 },
    ])
    expect(negativa.previsionSocial[0]?.excesosPendientes).toEqual([
      {
        anioOrigen: 2016,
        importeCentimos: 100_000,
        procedencia: "aportacion-contribuyente",
      },
    ])
  })

  it("aportaciones al cónyuge: 2.500 euros (2020), 1.000 (2021) y nada si sus rendimientos llegan a 8.000", () => {
    const caso = (anio: AnioFiscal, rendimientosConyuge: number) =>
      calcular(
        entrada(anio, {
          baseImponibleGeneralCentimos: 3_000_000,
          aportacionesAFavorDelConyuge: {
            importeCentimos: 300_000,
            rendimientosNetosTrabajoYActividadesConyugeCentimos:
              rendimientosConyuge,
          },
        })
      ).baseLiquidableGeneralCentimos
    expect(caso(2020, 0)).toBe(2_750_000)
    expect(caso(2021, 799_999)).toBe(2_900_000)
    expect(caso(2021, 800_000)).toBe(3_000_000)
    expect(
      Result.isFailure(
        calcularBaseLiquidable(
          entrada(2021, {
            tributacion: { _tag: "ConjuntaBiparental" },
            aportacionesAFavorDelConyuge: {
              importeCentimos: 100_000,
              rendimientosNetosTrabajoYActividadesConyugeCentimos: 0,
            },
          })
        )
      )
    ).toBe(true)
  })

  it("tributación conjunta: el límite de previsión social es individual por partícipe", () => {
    const resultado = calcular(
      entrada(2023, {
        tributacion: { _tag: "ConjuntaBiparental" },
        baseImponibleGeneralCentimos: 6_000_000,
        rendimientosNetosTrabajoYActividades: {
          declarante: 4_000_000,
          conyuge: 300_000,
        },
        previsionSocial: {
          declarante: aportaciones({ aportacionesPropiasCentimos: 150_000 }),
          conyuge: aportaciones({ aportacionesPropiasCentimos: 150_000 }),
        },
      })
    )
    expect(
      resultado.previsionSocial.map((calculada) => calculada.reduccionCentimos)
    ).toEqual([150_000, 90_000])
    expect(resultado.baseLiquidableGeneralCentimos).toBe(
      6_000_000 - 340_000 - 240_000
    )
  })
})

describe("regresiones de la auditoría fiscal (previsión social)", () => {
  const conRendimientos = (
    anio: AnioFiscal,
    previsionSocial: AportacionesPrevisionSocial
  ) =>
    calcularBaseLiquidable(
      entrada(anio, {
        baseImponibleGeneralCentimos: 10_000_000,
        rendimientosNetosTrabajoYActividades: {
          declarante: 10_000_000,
          conyuge: 0,
        },
        previsionSocial: { declarante: previsionSocial },
      })
    )

  it("2021: los excesos de aportaciones del contribuyente solo caben en los 2.000 euros; sin procedencia, rechazo", () => {
    const exceso2020 = (
      procedencia?: "aportacion-contribuyente" | "contribucion-promotor"
    ) =>
      conRendimientos(
        2021,
        aportaciones({
          excesosPendientes: [
            {
              anioOrigen: 2020,
              importeCentimos: 500_000,
              ...(procedencia === undefined ? {} : { procedencia }),
            },
          ],
        })
      )
    const propio = Result.getOrThrow(exceso2020("aportacion-contribuyente"))
      .previsionSocial[0]
    expect(propio?.reduccionCentimos).toBe(200_000)
    expect(propio?.excesosPendientes).toEqual([
      {
        anioOrigen: 2020,
        importeCentimos: 300_000,
        procedencia: "aportacion-contribuyente",
      },
    ])
    expect(
      Result.getOrThrow(exceso2020("contribucion-promotor")).previsionSocial[0]
        ?.reduccionCentimos
    ).toBe(500_000)
    expect(Result.isFailure(exceso2020())).toBe(true)
  })

  it("desde 2023: el multiplicador depende de que los rendimientos de la empresa superen 60.000 euros; sin el dato, rechazo", () => {
    const caso = (rendimientosIntegrosTrabajoEmpresaCentimos?: number) =>
      conRendimientos(
        2023,
        aportaciones({
          aportacionesPropiasCentimos: 150_000,
          instrumentosEmpleo: [
            {
              contribucionEmpresarialCentimos: 40_000,
              aportacionTrabajadorCentimos: 100_000,
              ...(rendimientosIntegrosTrabajoEmpresaCentimos === undefined
                ? {}
                : { rendimientosIntegrosTrabajoEmpresaCentimos }),
            },
          ],
        })
      )
    expect(
      Result.getOrThrow(caso(7_000_000)).previsionSocial[0]?.reduccionCentimos
    ).toBe(230_000)
    expect(
      Result.getOrThrow(caso(6_000_000)).previsionSocial[0]?.reduccionCentimos
    ).toBe(290_000)
    expect(Result.isFailure(caso())).toBe(true)
  })
})
