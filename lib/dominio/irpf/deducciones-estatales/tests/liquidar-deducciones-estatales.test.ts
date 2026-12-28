import { Effect, Exit } from "effect"
import { describe, expect, it } from "@effect/vitest"

import type { EntradaDeduccionesEstatales } from "../entrada"
import { TODAS_LAS_EVIDENCIAS } from "../evidencias"
import {
  aplicarDeduccionesEstatales,
  liquidarDeduccionesEstatales,
  type LiquidacionDeduccionesEstatales,
} from "../liquidar-deducciones-estatales"
import { donativo, donativos, entradaVacia } from "./entradas"

const aplicada = (liquidacion: LiquidacionDeduccionesEstatales) => {
  if (liquidacion._tag !== "Aplicada") {
    throw new Error(`Liquidación ${liquidacion._tag}`)
  }
  return liquidacion
}

/** Todas las deducciones modeladas, con hechos que dan derecho en el ejercicio. */
const entradaCompleta = (ejercicio: number): EntradaDeduccionesEstatales =>
  entradaVacia(ejercicio, {
    bases: {
      imponibleGeneralCentimos: 1_500_000,
      imponibleAhorroCentimos: 0,
      liquidableGeneralCentimos: 1_500_000,
      liquidableAhorroCentimos: 0,
    },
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
    alquilerViviendaHabitual: {
      cantidadesCentimos: 600_000,
      regimen: {
        _tag: "Articulo687",
        contratoYPagosAntesDe2015: true,
        derechoADeduccionAntesDe2015: true,
      },
    },
    donativos: donativos({ ley49: [donativo(10_000)] }),
    empresasNuevaCreacion: [
      { fecha: `${ejercicio}-11-02`, importeCentimos: 1_000_000 },
    ],
    eficienciaEnergetica: {
      reduccionDemandaCentimos: 100_000,
      mejoraConsumoCentimos: 0,
      rehabilitacionEdificio: {
        cantidadesEjercicioCentimos: 0,
        excesosPendientes: [],
        baseAcumuladaPreviaCentimos: 0,
      },
    },
    vehiculosElectricos: {
      vehiculo: {
        _tag: "Matriculacion",
        fechaAdquisicion: `${ejercicio}-07-01`,
        fechaMatriculacion: `${ejercicio}-07-15`,
        valorAdquisicionCentimos: 1_000_000,
      },
      puntoRecargaCentimos: 0,
    },
  })

const EJERCICIOS = Array.from({ length: 15 }, (_, i) => 2012 + i)

describe("trazabilidad de cada paso", () => {
  const catalogo = new Map(TODAS_LAS_EVIDENCIAS.map((e) => [e.id, e]))

  it.each(EJERCICIOS)(
    "%i: cada paso cita evidencias catalogadas vigentes en el ejercicio",
    (ejercicio) => {
      const liquidacion = aplicada(
        aplicarDeduccionesEstatales(entradaCompleta(ejercicio))
      )
      // Los pasos de deducciones no aplicables pueden citar la norma posterior
      // que explica su ausencia; los que cuantifican, no.
      const pasos = [
        ...liquidacion.deducciones.flatMap((r) =>
          r._tag === "Calculada" ? r.pasos : []
        ),
        ...liquidacion.pasos,
      ]
      expect(pasos.length).toBeGreaterThan(0)
      for (const p of pasos) {
        expect(p.evidencias.length, p.id).toBeGreaterThan(0)
        for (const e of p.evidencias) {
          expect(catalogo.get(e.id), `${p.id} → ${e.id}`).toBe(e)
          const vigencia = e.localizador.fechaVigencia ?? ""
          // Una redacción posterior al devengo solo vale si la prórroga se
          // dictó con efectos retroactivos al 1 de enero del ejercicio.
          const retroactiva = p.vigencia.historial.some((h) =>
            h.includes(`efectos 1-1-${ejercicio}`)
          )
          expect(
            vigencia <= `${ejercicio}-12-31` || retroactiva,
            `${p.id} → ${e.id}`
          ).toBe(true)
        }
      }
    }
  )

  it("los ids de evidencia no se repiten", () => {
    expect(catalogo.size).toBe(TODAS_LAS_EVIDENCIAS.length)
  })
})

describe("aplicación sobre la cuota íntegra (arts. 67 y 77)", () => {
  // Vivienda DT 18.ª: 678 + 678. Empresas 2024: 50 % de 10.000 = 5.000.
  // Eficiencia DA 50.ª.1: 20 % de 1.000 = 200.
  const entrada = (estatal: number, autonomica: number) =>
    entradaVacia(2024, {
      cuotasIntegras: {
        estatalCentimos: estatal,
        autonomicaCentimos: autonomica,
      },
      viviendaHabitual: entradaCompleta(2024).viviendaHabitual,
      empresasNuevaCreacion: [
        { fecha: "2024-05-01", importeCentimos: 1_000_000 },
      ],
      eficienciaEnergetica: entradaCompleta(2024).eficienciaEnergetica,
    })

  it("resta primero el art. 67.1 y después las disposiciones adicionales", () => {
    const liquidacion = aplicada(
      aplicarDeduccionesEstatales(entrada(600_000, 100_000))
    )
    expect(liquidacion.estatal.tramos).toEqual([
      {
        grupo: "articulo-67-1",
        deducibleCentimos: 567_800,
        aplicadoCentimos: 567_800,
        noAplicadoCentimos: 0,
      },
      {
        grupo: "disposiciones-adicionales",
        deducibleCentimos: 20_000,
        aplicadoCentimos: 20_000,
        noAplicadoCentimos: 0,
      },
    ])
    expect(liquidacion.estatal.cuotaResultanteCentimos).toBe(12_200)
    expect(liquidacion.autonomica.cuotaResultanteCentimos).toBe(32_200)
  })

  it("ningún gravamen baja de cero y lo que no cabe queda sin aplicar", () => {
    const liquidacion = aplicada(
      aplicarDeduccionesEstatales(entrada(100_000, 50_000))
    )
    expect(liquidacion.estatal.cuotaResultanteCentimos).toBe(0)
    expect(liquidacion.estatal.tramos.map((t) => t.noAplicadoCentimos)).toEqual(
      [467_800, 20_000]
    )
    expect(liquidacion.autonomica.cuotaResultanteCentimos).toBe(0)
    expect(liquidacion.autonomica.tramos[0].noAplicadoCentimos).toBe(17_800)
  })

  it("las deducciones ajenas comparten suma y suelo", () => {
    const liquidacion = aplicada(
      aplicarDeduccionesEstatales(
        entradaVacia(2024, {
          cuotasIntegras: {
            estatalCentimos: 10_000,
            autonomicaCentimos: 10_000,
          },
          ajenas: {
            articulo68EstatalCentimos: 4_000,
            articulo68AutonomicaCentimos: 4_000,
            autonomicasCentimos: 7_000,
          },
        })
      )
    )
    expect(liquidacion.estatal.cuotaResultanteCentimos).toBe(6_000)
    expect(liquidacion.autonomica.cuotaResultanteCentimos).toBe(0)
  })

  it("ceutaYMelilla entra por su campo dedicado separado de ajenas", () => {
    const liquidacion = aplicada(
      aplicarDeduccionesEstatales(
        entradaVacia(2015, {
          cuotasIntegras: {
            estatalCentimos: 364_904,
            autonomicaCentimos: 380_670,
          },
          ceutaYMelilla: {
            estatalCentimos: 140_582,
            autonomicaCentimos: 140_582,
          },
        })
      )
    )
    expect(liquidacion.estatal.cuotaResultanteCentimos).toBe(224_322)
    expect(liquidacion.autonomica.cuotaResultanteCentimos).toBe(240_088)
  })

  it("una deducción pendiente deja la liquidación incompleta, sin cuotas", () => {
    const liquidacion = aplicarDeduccionesEstatales(
      entradaVacia(2024, {
        donativos: donativos({
          ley49: [donativo(10_000, { actividadPrioritaria: true })],
        }),
      })
    )
    expect(liquidacion._tag).toBe("Incompleta")
    expect(
      liquidacion._tag === "Incompleta" &&
        liquidacion.causas.map((c) => c.clave)
    ).toEqual(["donativos"])
  })

  it("el estado global es verificado_boe sin interpretaciones", () => {
    expect(
      aplicada(aplicarDeduccionesEstatales(entrada(600_000, 100_000))).estado
    ).toBe("verificado_boe")
  })

  it("una interpretación en cualquier paso deja el estado pendiente", () => {
    const liquidacion = aplicada(
      aplicarDeduccionesEstatales(
        entradaVacia(2015, {
          donativos: donativos({ ley49: [donativo(100_000)] }),
        })
      )
    )
    expect(liquidacion.estado).toBe("pendiente_verificacion")
  })

  it("una base general negativa marca los pasos de cuota como interpretación", () => {
    const liquidacion = aplicada(
      aplicarDeduccionesEstatales(
        entradaVacia(2024, {
          bases: {
            imponibleGeneralCentimos: -100_000,
            imponibleAhorroCentimos: 500_000,
            liquidableGeneralCentimos: -100_000,
            liquidableAhorroCentimos: 500_000,
          },
        })
      )
    )
    expect(
      liquidacion.pasos.every((p) => p.estado === "pendiente_verificacion")
    ).toBe(true)
  })

  it("devuelve el arrastre de la rehabilitación del edificio", () => {
    const liquidacion = aplicada(
      aplicarDeduccionesEstatales(
        entradaVacia(2022, {
          eficienciaEnergetica: {
            reduccionDemandaCentimos: 0,
            mejoraConsumoCentimos: 0,
            rehabilitacionEdificio: {
              cantidadesEjercicioCentimos: 700_000,
              excesosPendientes: [],
              baseAcumuladaPreviaCentimos: 0,
            },
          },
        })
      )
    )
    expect(liquidacion.arrastreRehabilitacion).toEqual({
      excesosPendientes: [{ ejercicioOrigen: 2022, centimos: 200_000 }],
      excesosCaducados: [],
      excesosRechazados: [],
      baseAcumuladaCentimos: 500_000,
    })
  })
})

describe("deducciones no modeladas", () => {
  const referencias = (ejercicio: number) =>
    aplicada(
      aplicarDeduccionesEstatales(entradaVacia(ejercicio))
    ).noModeladas.map((n) => n.referencia)

  it("la DA 62.ª solo figura como reserva de concurrencia en 2026 y arts. 68.2/68.5/68.6/70 están modelados", () => {
    expect(referencias(2014)).not.toContain("Art. 68.6 LIRPF (2012-2014)")
    expect(referencias(2025)).not.toContain("DA 62.ª LIRPF (RDL 7/2026)")
    expect(referencias(2026)).toContain("DA 62.ª LIRPF (RDL 7/2026)")
  })
})

describe("entrada desconocida", () => {
  it.effect("decodifica y aplica una entrada válida", () =>
    Effect.gen(function* () {
      const liquidacion = yield* liquidarDeduccionesEstatales(
        entradaCompleta(2020)
      )
      expect(liquidacion._tag).toBe("Aplicada")
    })
  )

  it.effect("rechaza céntimos negativos o no enteros", () =>
    Effect.gen(function* () {
      const negativa = yield* Effect.exit(
        liquidarDeduccionesEstatales({
          ...entradaVacia(2020),
          cuotasIntegras: { estatalCentimos: -1, autonomicaCentimos: 0 },
        })
      )
      const fraccion = yield* Effect.exit(
        liquidarDeduccionesEstatales({
          ...entradaVacia(2020),
          empresasNuevaCreacion: [
            { fecha: "2020-01-01", importeCentimos: 1.5 },
          ],
        })
      )
      expect(Exit.isFailure(negativa)).toBe(true)
      expect(Exit.isFailure(fraccion)).toBe(true)
    })
  )

  it.effect("rechaza ejercicios fuera de 2012-2026", () =>
    Effect.gen(function* () {
      const salida = yield* Effect.exit(
        liquidarDeduccionesEstatales(entradaVacia(2027))
      )
      expect(Exit.isFailure(salida)).toBe(true)
    })
  )
})

describe("auditoría F11: reproducciones por la entrada pública", () => {
  // 10.000 € por cuota y 20.000 € de bases, como en la auditoría.
  const cuotaResultante = (entrada: EntradaDeduccionesEstatales) => {
    const liquidacion = aplicada(
      Effect.runSync(liquidarDeduccionesEstatales(entrada))
    )
    return {
      estatal: liquidacion.estatal.cuotaResultanteCentimos,
      autonomica: liquidacion.autonomica.cuotaResultanteCentimos,
    }
  }

  it("vivienda de 2012 acogida al art. 68.1.2.º: 1.356 € en 2014", () => {
    expect(
      cuotaResultante(
        entradaVacia(2014, {
          viviendaHabitual: {
            inversiones: [
              {
                _tag: "AdquisicionOConstruccion",
                cantidadesCentimos: 904_000,
                anteriorA2013: true,
              },
            ],
            deduccionPreviaA2013: {
              _tag: "ExcepcionArticulo68_1_2",
              supuesto: "inversion-en-viviendas-anteriores",
            },
            tramoAutonomico: { _tag: "Supletorio" },
          },
        })
      )
    ).toEqual({ estatal: 932_200, autonomica: 932_200 })
  })

  it("alquiler de 2026 con otra vivienda a 20 km bloqueada por resolución judicial: 200 €", () => {
    expect(
      cuotaResultante(
        entradaVacia(2026, {
          alquilerViviendaHabitual: {
            cantidadesCentimos: 200_000,
            regimen: {
              _tag: "Articulo686",
              otraVivienda: {
                _tag: "UsoImpedidoPorResolucion",
                resolucion: "judicial",
              },
            },
          },
        })
      )
    ).toEqual({ estatal: 980_000, autonomica: 1_000_000 })
  })

  it("exceso de la DA 50.ª.3 originado en 2020 aplicado en 2024: 0 €", () => {
    expect(
      cuotaResultante(
        entradaVacia(2024, {
          eficienciaEnergetica: {
            reduccionDemandaCentimos: 0,
            mejoraConsumoCentimos: 0,
            rehabilitacionEdificio: {
              cantidadesEjercicioCentimos: 0,
              excesosPendientes: [{ ejercicioOrigen: 2020, centimos: 500_000 }],
              baseAcumuladaPreviaCentimos: 500_000,
            },
          },
        })
      )
    ).toEqual({ estatal: 1_000_000, autonomica: 1_000_000 })
  })

  it("vehículo matriculado el 29-12-2026 y adquirido el 2-1-2027: 0 €", () => {
    expect(
      cuotaResultante(
        entradaVacia(2026, {
          vehiculosElectricos: {
            vehiculo: {
              _tag: "Matriculacion",
              fechaAdquisicion: "2027-01-02",
              fechaMatriculacion: "2026-12-29",
              valorAdquisicionCentimos: 3_000_000,
            },
            puntoRecargaCentimos: 0,
          },
        })
      )
    ).toEqual({ estatal: 1_000_000, autonomica: 1_000_000 })
  })
})
