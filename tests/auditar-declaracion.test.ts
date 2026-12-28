import Decimal from "decimal.js"
import { Effect, Exit } from "effect"
import { describe, expect, it } from "@effect/vitest"

import {
  CatalogoNormativo,
  DEVENGO_ORDINARIO,
  auditar,
  conMovilidad,
  construirGrafoProcedencia,
  crearMotorIrpf,
  formatearAuditoriaMarkdown,
  formatearLiquidacionMarkdown,
  liquidarAnualUnificada,
  sinDiscapacidad,
  sinMovilidad,
  todoElTrabajo,
  type EntradaLiquidacionAnualUnificada,
  type HechosCorte1,
} from "../lib/dominio/irpf"

const d = (valor: Decimal.Value) => new Decimal(valor)

const HECHOS_N024_2025: HechosCorte1 = {
  ejercicio: 2025,
  residencia: "castilla-la-mancha",
  devengo: DEVENGO_ORDINARIO,
  contribuyente: { edad: 40, discapacidad: sinDiscapacidad },
  trabajo: {
    rendimientoIntegroCentimos: 3_200_000,
    gastos: {
      cotizacionesSeguridadSocialCentimos: 0,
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
  aportacionesPrevisionSocialCentimos: 100_000,
  anualidadesAlimentosHijos: null,
  ceutaMelilla: null,
}

const ENTRADA_N024_INGRESO: EntradaLiquidacionAnualUnificada = {
  declaracion: {
    _tag: "General",
    hechos: HECHOS_N024_2025,
    pagosACuenta: [
      {
        clase: "rendimientos_trabajo",
        importe: d("5000.00"),
        origen: "certificado-n024-2025",
      },
    ],
  },
}

const HECHOS_EMPATE_OPEN_2018: HechosCorte1 = {
  ejercicio: 2018,
  residencia: "madrid",
  devengo: DEVENGO_ORDINARIO,
  contribuyente: { edad: 33, discapacidad: sinDiscapacidad },
  trabajo: {
    rendimientoIntegroCentimos: 2_984_630,
    gastos: {
      cotizacionesSeguridadSocialCentimos: 100_000,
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

const conCatalogo = <A, E>(efecto: Effect.Effect<A, E, CatalogoNormativo>) =>
  efecto.pipe(
    // @effect-diagnostics-next-line effect/strictEffectProvide:off
    Effect.provide(CatalogoNormativo.layer)
  )

describe("GrafoProcedencia y operación inversa auditar", () => {
  it.effect(
    "garantiza la invariante central: ninguna cifra fiscal carece de regla legal BOE e inputs, y el DAG es acíclico en orden topológico",
    () =>
      conCatalogo(
        Effect.gen(function* () {
          const liquidacion = yield* liquidarAnualUnificada(ENTRADA_N024_INGRESO)
          const grafo = construirGrafoProcedencia(liquidacion)

          expect(grafo.nodos.length).toBeGreaterThan(25)

          for (const nodo of grafo.nodos) {
            expect(typeof nodo.cifra.centimos).toBe("bigint")
            expect(nodo.cifra.euros).toMatch(/^-?\d+\.\d{2}$/)
            expect(nodo.cifra.formula.length).toBeGreaterThan(0)
            expect(nodo.cifra.entradas.length).toBeGreaterThan(0)
            expect(nodo.cifra.procedenciaLegal.length).toBeGreaterThan(0)
            for (const ref of nodo.cifra.procedenciaLegal) {
              expect(ref.urlOficial.startsWith("https://www.boe.es/")).toBe(true)
              expect(ref.precepto.length).toBeGreaterThan(0)
            }
            for (const depId of nodo.dependencias) {
              const dep = grafo.porId[depId]
              expect(dep).toBeDefined()
              expect(dep!.ordenTopologico).toBeLessThan(nodo.ordenTopologico)
            }
          }

          const md = formatearLiquidacionMarkdown(liquidacion, grafo)
          expect(md).toContain("[0670]")
          expect(md).toContain("811.00")
          expect(md).toContain("https://www.boe.es/")
        })
      )
  )

  it.effect(
    "coincidencia exacta en declaración completa produce 0 divergencias raíz y 0 derivadas",
    () =>
      conCatalogo(
        Effect.gen(function* () {
          const resultado = yield* auditar({
            entrada: ENTRADA_N024_INGRESO,
            declaracionExterna: {
              origen: "Renta WEB 2025",
              ejercicio: 2025,
              casillas: {
                "0435": { euros: "30000.00" },
                "0500": { euros: "29000.00" },
                "0505": { euros: "29000.00" },
                "0519": { euros: "5550.00" },
                "0520": { euros: "5550.00" },
                "0532": { euros: "2905.50" },
                "0533": { euros: "2905.50" },
                "0545": { euros: "2905.50" },
                "0546": { euros: "2905.50" },
                "0570": { euros: "2905.50" },
                "0571": { euros: "2905.50" },
                "0587": { euros: "5811.00" },
                "0595": { euros: "5811.00" },
                "0596": { euros: "5000.00" },
                "0609": { euros: "5000.00" },
                "0610": { euros: "811.00" },
                "0670": { euros: "811.00" },
              },
            },
          })

          expect(resultado.resumen.veredicto).toBe("coincide_exacto")
          expect(resultado.divergenciasRaiz).toHaveLength(0)
          expect(resultado.divergenciasDerivadas).toHaveLength(0)
          expect(resultado.coincidencias).toHaveLength(17)
          expect(resultado.resumen.resultadoMotor.centimos).toBe(81_100n)
          expect(
            resultado.resumen.resultadoMotor.procedenciaLegal.length
          ).toBeGreaterThan(0)
        })
      )
  )

  it.effect(
    "error en rendimiento neto del trabajo (+1.000 €) se aísla como 1 única divergencia raíz y el resto en cascada apuntando a ella",
    () =>
      conCatalogo(
        Effect.gen(function* () {
          // Si la gestoría omite 1.000 € de gasto deducible del trabajo:
          // BIG sube de 30.000 a 31.000 €, BLG de 29.000 a 30.000 €,
          // cuota estatal (+15 % = +150 € -> 3.055,50 €), autonómica (+15 % = +150 € -> 3.055,50 €),
          // cuota líquida total 6.111,00 €, resultado 1.111,00 €.
          const resultado = yield* auditar({
            entrada: ENTRADA_N024_INGRESO,
            declaracionExterna: {
              origen: "Gestoría ejemplo",
              ejercicio: 2025,
              hitos: {
                "trabajo.rendimiento_neto": { euros: "31000.00" },
              },
              casillas: {
                "0435": { euros: "31000.00" },
                "0500": { euros: "30000.00" },
                "0505": { euros: "30000.00" },
                "0532": { euros: "3055.50" },
                "0533": { euros: "3055.50" },
                "0545": { euros: "3055.50" },
                "0546": { euros: "3055.50" },
                "0570": { euros: "3055.50" },
                "0571": { euros: "3055.50" },
                "0587": { euros: "6111.00" },
                "0595": { euros: "6111.00" },
                "0610": { euros: "1111.00" },
                "0670": { euros: "1111.00" },
              },
            },
          })

          expect(resultado.resumen.veredicto).toBe("con_divergencias")
          expect(resultado.divergenciasRaiz).toHaveLength(1)
          const raiz = resultado.divergenciasRaiz[0]!
          expect(raiz.nodo.id).toBe("trabajo.rendimiento_neto")
          expect(raiz.diferencia.deltaCentimos).toBe(100_000n)
          expect(raiz.hipotesis[0].codigo).toBe(
            "gasto_deducible_o_reduccion_trabajo"
          )
          expect(
            raiz.nodo.cifra.procedenciaLegal.some(
              (r) => r.idPasaje === "boe-a-2006-20764.a19.2f"
            )
          ).toBe(true)

          // Todas las 13 casillas aguas abajo son derivadas, nunca causas raíz independientes
          expect(resultado.divergenciasDerivadas).toHaveLength(13)
          for (const derivada of resultado.divergenciasDerivadas) {
            expect(derivada.causadaPor).toEqual(["trabajo.rendimiento_neto"])
          }
          expect(raiz.afectaA).toHaveLength(13)
        })
      )
  )

  it.effect(
    "deducción autonómica omitida (500 €) produce 1 divergencia raíz en cuota líquida autonómica y 5 derivadas en cierre",
    () =>
      conCatalogo(
        Effect.gen(function* () {
          const entradaConDeduccion: EntradaLiquidacionAnualUnificada = {
            declaracion: {
              _tag: "General",
              hechos: {
                ...HECHOS_N024_2025,
                deduccionesEstatales: {
                  ajenas: {
                    articulo68EstatalCentimos: 0,
                    articulo68AutonomicaCentimos: 0,
                    autonomicasCentimos: 50_000,
                  },
                },
              },
              pagosACuenta: [
                {
                  clase: "rendimientos_trabajo",
                  importe: d("5000.00"),
                  origen: "certificado-n024-2025",
                },
              ],
            },
          }

          // La declaración externa omite la deducción autonómica de 500 €
          const resultado = yield* auditar({
            entrada: entradaConDeduccion,
            declaracionExterna: {
              origen: "Borrador sin deducción autonómica",
              ejercicio: 2025,
              casillas: {
                "0545": { euros: "2905.50" },
                "0546": { euros: "2905.50" },
                "0570": { euros: "2905.50" },
                "0571": { euros: "2905.50" }, // motor calcula 2405.50 -> +500 €
                "0586": { euros: "2905.50" },
                "0587": { euros: "5811.00" },
                "0595": { euros: "5811.00" },
                "0610": { euros: "811.00" },
                "0670": { euros: "811.00" },
              },
            },
          })

          expect(resultado.coincidencias).toHaveLength(3)
          expect(resultado.divergenciasRaiz).toHaveLength(1)
          const raiz = resultado.divergenciasRaiz[0]!
          expect(raiz.nodo.id).toBe("cuota_liquida.autonomica")
          expect(raiz.nodo.casillaModelo100).toBe("0571")
          expect(raiz.diferencia.deltaCentimos).toBe(50_000n)
          expect(raiz.hipotesis[0].codigo).toBe(
            "deduccion_autonomica_omitida_o_discrepante"
          )

          expect(resultado.divergenciasDerivadas).toHaveLength(5)
          for (const dDer of resultado.divergenciasDerivadas) {
            expect(dDer.causadaPor).toEqual(["cuota_liquida.autonomica"])
          }

          const md = formatearAuditoriaMarkdown(resultado)
          expect(md).toContain("## Divergencias raíz")
          expect(md).toContain("## Divergencias derivadas (cascada)")
          expect(md).toContain("deduccion_autonomica_omitida_o_discrepante")
        })
      )
  )

  it.effect(
    "declaración parcial con solo 4 casillas propaga a través de nodos no observados sin duplicar causas raíz",
    () =>
      conCatalogo(
        Effect.gen(function* () {
          const resultado = yield* auditar({
            entrada: ENTRADA_N024_INGRESO,
            declaracionExterna: {
              origen: "Resumen parcial gestoría (4 casillas)",
              ejercicio: 2025,
              casillas: {
                "0435": { euros: "31000.00" }, // +1.000 €
                "0545": { euros: "3055.50" }, // +150 € exacto por escala
                "0570": { euros: "3055.50" }, // +150 € exacto
                "0670": { euros: "1111.00" }, // +300 € exacto (estatal + autonómica)
              },
            },
          })

          expect(resultado.divergenciasRaiz).toHaveLength(1)
          expect(resultado.divergenciasRaiz[0]!.nodo.id).toBe(
            "bases.base_imponible_general"
          )
          expect(resultado.divergenciasDerivadas).toHaveLength(3)
          expect(
            resultado.divergenciasDerivadas.map((dDer) => dDer.nodo.casillaModelo100)
          ).toEqual(["0545", "0570", "0670"])
          for (const dDer of resultado.divergenciasDerivadas) {
            expect(dDer.causadaPor).toEqual(["bases.base_imponible_general"])
          }
        })
      )
  )

  it.effect(
    "múltiples causas raíz independientes en ramas disjuntas (mínimo estatal + retenciones) convergen correctamente en cuota diferencial y resultado",
    () =>
      conCatalogo(
        Effect.gen(function* () {
          // Rama 1: mínimo estatal en externa es 2.550 € en vez de 5.550 € (-3.000 € -> +285 € en cuota estatal al 9,5 %)
          //   Escala estatal sobre 2.550 € = 242,25 € (vs 527,25 € -> +285 € en 0532/0545/0570)
          // Rama 2: retenciones del trabajo 0596 son 5.300 € en vez de 5.000 € (+300 € en pagos a cuenta)
          // Resultado neto: 811,00 + 285,00 - 300,00 = 796,00 €
          const resultado = yield* auditar({
            entrada: ENTRADA_N024_INGRESO,
            declaracionExterna: {
              origen: "Declaración con dos errores independientes",
              ejercicio: 2025,
              casillas: {
                "0519": { euros: "2550.00" }, // raíz 1: -3.000 €
                "0532": { euros: "3190.50" }, // derivada solo de 0519 (+285 €)
                "0570": { euros: "3190.50" }, // derivada solo de 0519
                "0596": { euros: "5300.00" }, // raíz 2: +300 €
                "0609": { euros: "5300.00" }, // derivada solo de 0596
                "0610": { euros: "796.00" }, // derivada de ambas raíces
                "0670": { euros: "796.00" }, // derivada de ambas raíces
              },
            },
          })

          expect(resultado.divergenciasRaiz).toHaveLength(2)
          expect(resultado.divergenciasRaiz.map((r) => r.nodo.id)).toEqual([
            "minimos.estatal",
            "cierre.pagos_rendimientos_trabajo",
          ])
          expect(resultado.divergenciasRaiz[0]!.hipotesis[0].codigo).toBe(
            "minimo_personal_familiar_o_discapacidad"
          )
          expect(resultado.divergenciasRaiz[1]!.hipotesis[0].codigo).toBe(
            "pagos_a_cuenta_o_retenciones"
          )

          const porId = new Map(
            resultado.divergenciasDerivadas.map((der) => [der.nodo.id, der])
          )
          expect(porId.get("cuota_general.estatal")?.causadaPor).toEqual([
            "minimos.estatal",
          ])
          expect(porId.get("cierre.total_pagos_a_cuenta")?.causadaPor).toEqual([
            "cierre.pagos_rendimientos_trabajo",
          ])
          expect(porId.get("cierre.cuota_diferencial")?.causadaPor).toEqual([
            "minimos.estatal",
            "cierre.pagos_rendimientos_trabajo",
          ])
          expect(porId.get("cierre.resultado_declaracion")?.causadaPor).toEqual([
            "minimos.estatal",
            "cierre.pagos_rendimientos_trabajo",
          ])
        })
      )
  )

  it.effect(
    "detecta un segundo error compuesto en la misma rama cuando el salto residual no lo explica el arrastre upstream",
    () =>
      conCatalogo(
        Effect.gen(function* () {
          // 0435 sube +1.000 € (arrastra +150 € a 0571 -> 3.055,50 €),
          // pero además 0571 aparece con 3.455,50 € (+400 € extra inexplicados).
          const resultado = yield* auditar({
            entrada: ENTRADA_N024_INGRESO,
            declaracionExterna: {
              origen: "Error compuesto",
              ejercicio: 2025,
              casillas: {
                "0435": { euros: "31000.00" },
                "0571": { euros: "3455.50" },
              },
            },
          })

          expect(resultado.divergenciasRaiz).toHaveLength(2)
          const segunda = resultado.divergenciasRaiz[1]!
          expect(segunda.nodo.id).toBe("cuota_liquida.autonomica")
          expect(segunda.arrastrePrevioCentimos).toBe(15_000n)
          expect(segunda.deltaResidualCentimos).toBe(40_000n)
        })
      )
  )

  it.effect(
    "identifica empate a medio céntimo (0,01 €) en el caso real Open 2018 (casilla 0532: 2.582,45 € vs 2.582,44 €)",
    () =>
      conCatalogo(
        Effect.gen(function* () {
          const resultado = yield* auditar({
            entrada: {
              declaracion: {
                _tag: "General",
                hechos: HECHOS_EMPATE_OPEN_2018,
                pagosACuenta: [],
              },
            },
            declaracionExterna: {
              origen: "Renta WEB Open 2018",
              ejercicio: 2018,
              casillas: {
                "0505": { euros: "26846.30" },
                "0532": { euros: "2582.44" }, // motor half-up: 2582.45 (empate 0,005 €)
                "0545": { euros: "2582.44" }, // derivada del empate en 0532
              },
            },
          })

          expect(resultado.resumen.veredicto).toBe(
            "divergencia_empate_medio_centimo"
          )
          expect(resultado.divergenciasRaiz).toHaveLength(1)
          const raiz = resultado.divergenciasRaiz[0]!
          expect(raiz.nodo.casillaModelo100).toBe("0532")
          expect(raiz.diferencia.deltaCentimos).toBe(-1n)
          expect(raiz.hipotesis[0].codigo).toBe("empate_medio_centimo")
          expect(resultado.divergenciasDerivadas).toHaveLength(1)
          expect(resultado.divergenciasDerivadas[0]!.causadaPor).toEqual([
            "cuota_general.estatal",
          ])
        })
      )
  )

  it.effect(
    "falla en cerrado en la frontera («parse, don't validate») ante flotantes, declaraciones vacías, ejercicio distinto o valores contradictorios",
    () =>
      conCatalogo(
        Effect.gen(function* () {
          const flotante = yield* Effect.exit(
            auditar({
              entrada: ENTRADA_N024_INGRESO,
              declaracionExterna: { casillas: { "0670": 811.55 } },
            })
          )
          expect(Exit.isFailure(flotante)).toBe(true)

          const vacia = yield* Effect.exit(
            auditar({
              entrada: ENTRADA_N024_INGRESO,
              declaracionExterna: { origen: "vacía" },
            })
          )
          expect(Exit.isFailure(vacia)).toBe(true)

          const anioDistinto = yield* Effect.exit(
            auditar({
              entrada: ENTRADA_N024_INGRESO,
              declaracionExterna: {
                ejercicio: 2024,
                casillas: { "0670": { euros: "811.00" } },
              },
            })
          )
          expect(Exit.isFailure(anioDistinto)).toBe(true)

          const contradictoria = yield* Effect.exit(
            auditar({
              entrada: ENTRADA_N024_INGRESO,
              declaracionExterna: {
                casillas: { "0670": { euros: "811.00" } },
                hitos: { resultado_declaracion: { euros: "812.00" } },
              },
            })
          )
          expect(Exit.isFailure(contradictoria)).toBe(true)
        })
      )
  )

  it.effect(
    "expone auditar, auditarExit y grafoProcedencia desde crearMotorIrpf()",
    () =>
      Effect.acquireUseRelease(
        Effect.sync(() => crearMotorIrpf()),
        (motor) =>
          Effect.gen(function* () {
            const liq = yield* Effect.promise(() =>
              motor.liquidarAnual(ENTRADA_N024_INGRESO)
            )
            const grafo = motor.grafoProcedencia(liq)
            expect(grafo.porCasilla["0670"]).toBe("cierre.resultado_declaracion")

            const aud = yield* Effect.promise(() =>
              motor.auditar({
                entrada: ENTRADA_N024_INGRESO,
                declaracionExterna: {
                  casillas: { "0670": { euros: "811.00" } },
                },
              })
            )
            expect(aud.resumen.veredicto).toBe("coincide_exacto")

            const fallo = yield* Effect.promise(() =>
              motor.auditarExit({
                entrada: ENTRADA_N024_INGRESO,
                declaracionExterna: {
                  casillas: { "9999": { euros: "100.00" } },
                },
              })
            )
            expect(Exit.isFailure(fallo)).toBe(true)
          }),
        (motor) => Effect.promise(() => motor.dispose())
      )
  )

  it.effect(
    "recalcula la reducción no lineal del trabajo (art. 20) al propagar salario de 18.000 € a 19.000 € sin crear una falsa raíz en base imponible",
    () =>
      conCatalogo(
        Effect.gen(function* () {
          const entrada18k: EntradaLiquidacionAnualUnificada = {
            declaracion: {
              _tag: "General",
              hechos: {
                ...HECHOS_N024_2025,
                trabajo: {
                  ...HECHOS_N024_2025.trabajo!,
                  rendimientoIntegroCentimos: 1_800_000,
                },
              },
              pagosACuenta: [
                {
                  clase: "rendimientos_trabajo",
                  importe: d("5000.00"),
                  origen: "certificado-n024-18k",
                },
              ],
            },
          }

          // Con 18.000 €, art. 20 = 1.992,15 € (BIG = 14.007,85 €).
          // Con 19.000 €, art. 20 baja a 852,15 € (delta -1.140,00 €),
          // BIG sube a 16.147,85 € y resultado 0670 a -3.041,52 €.
          const resultado = yield* auditar({
            entrada: entrada18k,
            declaracionExterna: {
              origen: "Declaración externa 19.000 €",
              ejercicio: 2025,
              hitos: {
                "trabajo.rendimiento_integro": { euros: "19000.00" },
              },
              casillas: {
                "0435": { euros: "16147.85" },
                "0670": { euros: "-3041.52" },
              },
            },
          })

          expect(
            resultado.grafo.porId["trabajo.reduccion_art20"]?.cifra.centimos
          ).toBe(199_215n)
          expect(resultado.divergenciasRaiz).toHaveLength(1)
          expect(resultado.divergenciasRaiz[0]!.nodo.id).toBe(
            "trabajo.rendimiento_integro"
          )
          expect(resultado.divergenciasRaiz[0]!.diferencia.deltaCentimos).toBe(
            100_000n
          )
          expect(resultado.divergenciasDerivadas).toHaveLength(2)
          expect(
            resultado.divergenciasDerivadas.map((der) => der.nodo.id)
          ).toEqual([
            "bases.base_imponible_general",
            "cierre.resultado_declaracion",
          ])
          for (const der of resultado.divergenciasDerivadas) {
            expect(der.causadaPor).toEqual(["trabajo.rendimiento_integro"])
          }
        })
      )
  )

  it.effect(
    "no engulle como cascada un error local adicional en trabajo.reduccion_art20 ni en nodos derivados no lineales",
    () =>
      conCatalogo(
        Effect.gen(function* () {
          // N024: salario pasa de 32.000 a 33.000 € (art. 20 sigue siendo 0 €),
          // y además la declaración externa consigna 500 € indebidos en art. 20.
          const resultado = yield* auditar({
            entrada: ENTRADA_N024_INGRESO,
            declaracionExterna: {
              origen: "Error doble salario + art. 20",
              ejercicio: 2025,
              hitos: {
                "trabajo.rendimiento_integro": { euros: "33000.00" },
                "trabajo.reduccion_art20": { euros: "500.00" },
              },
            },
          })

          expect(resultado.divergenciasRaiz).toHaveLength(2)
          expect(resultado.divergenciasDerivadas).toHaveLength(0)
          expect(resultado.divergenciasRaiz.map((r) => r.nodo.id)).toEqual([
            "trabajo.rendimiento_integro",
            "trabajo.reduccion_art20",
          ])
          const raizArt20 = resultado.divergenciasRaiz[1]!
          expect(raizArt20.arrastrePrevioCentimos).toBe(0n)
          expect(raizArt20.deltaResidualCentimos).toBe(50_000n)

          // También un error local en un nodo DerivadaNoLineal (p. ej. deducciones autonómicas)
          // debe emerger como segunda raíz y nunca esconderse en divergenciasDerivadas.
          const conErrorNoLineal = yield* auditar({
            entrada: ENTRADA_N024_INGRESO,
            declaracionExterna: {
              origen: "Error salario + deducción autonómica ficticia",
              ejercicio: 2025,
              casillas: {
                "0435": { euros: "31000.00" },
              },
              hitos: {
                "deducciones.autonomica_total": { euros: "500.00" },
              },
            },
          })
          expect(conErrorNoLineal.divergenciasRaiz.map((r) => r.nodo.id)).toEqual([
            "bases.base_imponible_general",
            "deducciones.autonomica_total",
          ])
          expect(conErrorNoLineal.divergenciasDerivadas).toHaveLength(0)
        })
      )
  )

  it.effect(
    "propaga la escala progresiva del ahorro pre-2015 (2014) sobre la base neta del mínimo sin residuos ficticios",
    () =>
      conCatalogo(
        Effect.gen(function* () {
          const entradaAhorro2014: EntradaLiquidacionAnualUnificada = {
            declaracion: {
              _tag: "General",
              hechos: {
                ejercicio: 2014,
                residencia: "castilla-la-mancha",
                devengo: DEVENGO_ORDINARIO,
                contribuyente: { edad: 40, discapacidad: sinDiscapacidad },
                trabajo: null,
                capitalInmobiliario: [],
                capitalMobiliario: [
                  {
                    rendimientoIntegroCentimos: 900_000,
                    gastosDeduciblesCentimos: 0,
                    origen: {
                      _tag: "CesionCapitales",
                      entidadVinculada: false,
                    },
                    obtenidoEnCeutaMelilla: false,
                  },
                ],
                transmisiones: [],
                gananciasNoTransmision: [],
                saldosPendientesGananciasAhorro: [],
                descendientes: [],
                ascendientes: [],
                aportacionesPrevisionSocialCentimos: 0,
                anualidadesAlimentosHijos: null,
                ceutaMelilla: null,
              },
              pagosACuenta: [],
            },
          }

          // Base del ahorro sube de 9.000 a 10.000 € en 2014 (mínimo 5.151 €):
          // base neta = 4.849 € -> estatal 460,66 + complemento 96,98 = 557,64 € (541),
          // autonómica 460,66 € (542), resultado 1.018,30 € (610).
          const resultado = yield* auditar({
            entrada: entradaAhorro2014,
            declaracionExterna: {
              origen: "Renta 2014 ahorro 10.000 €",
              ejercicio: 2014,
              casillas: {
                "495": { euros: "10000.00" },
                "541": { euros: "557.64" },
                "542": { euros: "460.66" },
                "610": { euros: "1018.30" },
              },
            },
          })

          expect(resultado.divergenciasRaiz).toHaveLength(1)
          expect(resultado.divergenciasRaiz[0]!.nodo.id).toBe(
            "bases.base_liquidable_ahorro"
          )
          expect(resultado.divergenciasRaiz[0]!.nodo.casillaModelo100).toBe("495")
          expect(resultado.divergenciasDerivadas).toHaveLength(3)
          expect(
            resultado.divergenciasDerivadas.map((der) => der.nodo.casillaModelo100)
          ).toEqual(["541", "542", "610"])
          for (const der of resultado.divergenciasDerivadas) {
            expect(der.causadaPor).toEqual(["bases.base_liquidable_ahorro"])
            expect(der.valorEsperadoPorArrastreCentimos).toBe(
              der.diferencia.externoCentimos
            )
          }
        })
      )
  )

  it.effect(
    "recalcula la cuota general con anualidades por alimentos separadas al variar la base sin fragmentar en múltiples raíces",
    () =>
      conCatalogo(
        Effect.gen(function* () {
          const entradaAnualidades: EntradaLiquidacionAnualUnificada = {
            declaracion: {
              _tag: "General",
              hechos: {
                ...HECHOS_N024_2025,
                anualidadesAlimentosHijos: {
                  importeCentimos: 400_000,
                  perceptores: [{ _tag: "SinMinimo" }],
                },
              },
              pagosACuenta: [
                {
                  clase: "rendimientos_trabajo",
                  importe: d("5000.00"),
                  origen: "certificado-n024-anualidades",
                },
              ],
            },
          }

          // Con salario 32.000 -> 33.000 € (0505: 29.000 -> 30.000 €),
          // 0532 pasa a 2.647,40 € y 0670 a 294,80 €.
          const desdeBase = yield* auditar({
            entrada: entradaAnualidades,
            declaracionExterna: {
              origen: "Externa con anualidades (desde 0505)",
              ejercicio: 2025,
              casillas: {
                "0505": { euros: "30000.00" },
                "0532": { euros: "2647.40" },
                "0670": { euros: "294.80" },
              },
            },
          })

          expect(desdeBase.divergenciasRaiz).toHaveLength(1)
          expect(desdeBase.divergenciasRaiz[0]!.nodo.casillaModelo100).toBe("0505")
          expect(desdeBase.divergenciasDerivadas).toHaveLength(2)
          expect(
            desdeBase.divergenciasDerivadas.map((der) => der.nodo.casillaModelo100)
          ).toEqual(["0532", "0670"])
          for (const der of desdeBase.divergenciasDerivadas) {
            expect(der.causadaPor).toEqual([
              "bases.base_liquidable_general_sometida_gravamen",
            ])
          }

          const desdeIntegro = yield* auditar({
            entrada: entradaAnualidades,
            declaracionExterna: {
              origen: "Externa con anualidades (desde salario)",
              ejercicio: 2025,
              hitos: {
                "trabajo.rendimiento_integro": { euros: "33000.00" },
              },
              casillas: {
                "0505": { euros: "30000.00" },
                "0532": { euros: "2647.40" },
                "0670": { euros: "294.80" },
              },
            },
          })

          expect(desdeIntegro.divergenciasRaiz).toHaveLength(1)
          expect(desdeIntegro.divergenciasRaiz[0]!.nodo.id).toBe(
            "trabajo.rendimiento_integro"
          )
          expect(desdeIntegro.divergenciasDerivadas).toHaveLength(3)
          for (const der of desdeIntegro.divergenciasDerivadas) {
            expect(der.causadaPor).toEqual(["trabajo.rendimiento_integro"])
          }
        })
      )
  )

  it.effect(
    "registra casillas estándar de pagos a cuenta con 0,00 € cuando pagosACuenta está vacío y aísla la retención omitida en 0596",
    () =>
      conCatalogo(
        Effect.gen(function* () {
          const entradaSinPagos: EntradaLiquidacionAnualUnificada = {
            declaracion: {
              _tag: "General",
              hechos: HECHOS_N024_2025,
              pagosACuenta: [],
            },
          }

          const resultado = yield* auditar({
            entrada: entradaSinPagos,
            declaracionExterna: {
              origen: "Declaración con retención 0596 = 5.000 €",
              ejercicio: 2025,
              casillas: {
                "0596": { euros: "5000.00" },
                "0609": { euros: "5000.00" },
                "0670": { euros: "811.00" },
              },
            },
          })

          expect(resultado.divergenciasRaiz).toHaveLength(1)
          const raiz = resultado.divergenciasRaiz[0]!
          expect(raiz.nodo.id).toBe("cierre.pagos_rendimientos_trabajo")
          expect(raiz.nodo.casillaModelo100).toBe("0596")
          expect(raiz.diferencia.calculadoCentimos).toBe(0n)
          expect(raiz.diferencia.externoCentimos).toBe(500_000n)
          expect(raiz.hipotesis[0].codigo).toBe("pagos_a_cuenta_o_retenciones")

          expect(resultado.divergenciasDerivadas).toHaveLength(2)
          expect(
            resultado.divergenciasDerivadas.map((der) => der.nodo.casillaModelo100)
          ).toEqual(["0609", "0670"])
          for (const der of resultado.divergenciasDerivadas) {
            expect(der.causadaPor).toEqual(["cierre.pagos_rendimientos_trabajo"])
          }
        })
      )
  )

  it.effect(
    "expone en trabajo.gastos_deducibles todas las partidas reales y sus referencias BOE (cuotas sindicales, SS, colegio, defensa, movilidad, discapacidad)",
    () =>
      conCatalogo(
        Effect.gen(function* () {
          // Repro exacto: 2.100 € de gastos (100 € cuotas sindicales + 2.000 € art. 19.2.f)
          const liqSindical = yield* liquidarAnualUnificada({
            declaracion: {
              _tag: "General",
              hechos: {
                ...HECHOS_N024_2025,
                trabajo: {
                  ...HECHOS_N024_2025.trabajo!,
                  gastos: {
                    ...HECHOS_N024_2025.trabajo!.gastos,
                    cuotasSindicalesCentimos: 10_000,
                  },
                },
              },
              pagosACuenta: [],
            },
          })
          const grafoSindical = construirGrafoProcedencia(liqSindical)
          const nodoSindical = grafoSindical.porId["trabajo.gastos_deducibles"]!
          expect(nodoSindical.cifra.centimos).toBe(210_000n)
          const sumaSindical = nodoSindical.cifra.entradas.reduce(
            (acc, e) => acc + (e.centimos ?? 0n),
            0n
          )
          expect(sumaSindical).toBe(210_000n)
          expect(
            nodoSindical.cifra.entradas.some(
              (e) =>
                e.clave === "trabajo.gastos.cuotasSindicalesCentimos" &&
                e.centimos === 10_000n
            )
          ).toBe(true)
          expect(
            nodoSindical.cifra.procedenciaLegal.some((r) =>
              r.precepto.includes("19.2.d")
            )
          ).toBe(true)
          expect(
            nodoSindical.cifra.procedenciaLegal.some(
              (r) =>
                r.idPasaje === "boe-a-2006-20764.a19.2f" ||
                r.precepto.includes("19.2.f")
            )
          ).toBe(true)

          // Cobertura completa de partidas del art. 19.2.a–f)
          const liqCompleto = yield* liquidarAnualUnificada({
            declaracion: {
              _tag: "General",
              hechos: {
                ...HECHOS_N024_2025,
                trabajo: {
                  ...HECHOS_N024_2025.trabajo!,
                  gastos: {
                    cotizacionesSeguridadSocialCentimos: 150_000,
                    derechosPasivosCentimos: 0,
                    colegiosHuerfanosCentimos: 0,
                    cuotasSindicalesCentimos: 10_000,
                    colegioProfesionalObligatorioCentimos: 20_000,
                    defensaJuridicaCentimos: 15_000,
                  },
                  movilidadGeografica: conMovilidad,
                  discapacidadTrabajadorActivo: {
                    _tag: "Discapacidad33a64",
                    necesitaAyudaOMovilidadReducida: false,
                  },
                },
              },
              pagosACuenta: [],
            },
          })
          const grafoCompleto = construirGrafoProcedencia(liqCompleto)
          const nodoCompleto = grafoCompleto.porId["trabajo.gastos_deducibles"]!
          // 1.500 + 100 + 200 + 150 + 2.000 (general) + 2.000 (movilidad) + 3.500 (discapacidad) = 9.450 €
          expect(nodoCompleto.cifra.centimos).toBe(945_000n)
          const sumaCompleta = nodoCompleto.cifra.entradas.reduce(
            (acc, e) => acc + (e.centimos ?? 0n),
            0n
          )
          expect(sumaCompleta).toBe(945_000n)
          const claves = nodoCompleto.cifra.entradas.map((e) => e.clave)
          expect(claves).toEqual([
            "trabajo.gastos.cotizacionesSeguridadSocialCentimos",
            "trabajo.gastos.cuotasSindicalesCentimos",
            "trabajo.gastos.colegioProfesionalObligatorioCentimos",
            "trabajo.gastos.defensaJuridicaCentimos",
            "trabajo.gastos.otrosGastosArt19_2f",
            "trabajo.gastos.movilidadGeografica",
            "trabajo.gastos.discapacidadTrabajadorActivo",
          ])
          const preceptos = nodoCompleto.cifra.procedenciaLegal.map(
            (r) => r.precepto
          )
          expect(preceptos.some((p) => p.includes("19.2.a"))).toBe(true)
          expect(preceptos.some((p) => p.includes("19.2.d"))).toBe(true)
          expect(preceptos.some((p) => p.includes("art. 10"))).toBe(true)
          expect(preceptos.some((p) => p.includes("19.2.e"))).toBe(true)
          expect(preceptos.some((p) => p.includes("párrafo segundo"))).toBe(true)
          expect(preceptos.some((p) => p.includes("párrafo tercero"))).toBe(true)
        })
      )
  )

  it.effect(
    "preserva los límites por trabajo del art. 11.2 RIRPF en trabajo.gastos_deducibles sin repartos heurísticos",
    () =>
      conCatalogo(
        Effect.gen(function* () {
          // Dos trabajos con 32.000 € en total: el A con 100 € de incremento por movilidad y el B con
          // 3.500 € por discapacidad (art. 19.2.f LIRPF). Cada límite del art. 11.2 RIRPF va con su trabajo.
          const liqDisjuntos = yield* liquidarAnualUnificada({
            declaracion: {
              _tag: "General",
              hechos: {
                ...HECHOS_N024_2025,
                contribuyente: {
                  ...HECHOS_N024_2025.contribuyente,
                  discapacidad: {
                    _tag: "Discapacidad33a64",
                    necesitaAyudaOMovilidadReducida: false,
                  },
                },
                trabajo: {
                  ...HECHOS_N024_2025.trabajo!,
                  rendimientoIntegroCentimos: 3_200_000,
                  movilidadGeografica: conMovilidad,
                  discapacidadTrabajadorActivo: {
                    _tag: "Discapacidad33a64",
                    necesitaAyudaOMovilidadReducida: false,
                  },
                  atribucionIncrementos: {
                    _tag: "PorTrabajo",
                    trabajos: [
                      {
                        rendimientoPrevioCentimos: 10_000,
                        generaMovilidad: true,
                        generaDiscapacidad: false,
                      },
                      {
                        rendimientoPrevioCentimos: 350_000,
                        generaMovilidad: false,
                        generaDiscapacidad: true,
                      },
                    ],
                  },
                },
              },
              pagosACuenta: [],
            },
          })
          const grafoDisjuntos = construirGrafoProcedencia(liqDisjuntos)
          const nodoDisjuntos =
            grafoDisjuntos.porId["trabajo.gastos_deducibles"]!
          expect(nodoDisjuntos.cifra.centimos).toBe(560_000n)
          expect(nodoDisjuntos.cifra.euros).toBe("5600.00")
          expect(
            nodoDisjuntos.cifra.entradas.map((e) => ({
              clave: e.clave,
              centimos: e.centimos,
              valor: e.valor,
              origen: e.origen,
            }))
          ).toEqual([
            {
              clave: "trabajo.gastos.otrosGastosArt19_2f",
              centimos: 200_000n,
              valor: "2000.00 EUR",
              origen: "catalogo",
            },
            {
              clave: "trabajo.gastos.movilidadGeografica",
              centimos: 10_000n,
              valor: "100.00 EUR",
              origen: "catalogo",
            },
            {
              clave: "trabajo.gastos.discapacidadTrabajadorActivo",
              centimos: 350_000n,
              valor: "3500.00 EUR",
              origen: "catalogo",
            },
          ])
          expect(nodoDisjuntos.cifra.formula).toContain(
            "mín(2.000,00, 100,00)) (100.00 EUR)"
          )
          expect(nodoDisjuntos.cifra.formula).toContain(
            "mín(3.500,00, 3.500,00)) (3500.00 EUR)"
          )
          const preceptosDisjuntos = nodoDisjuntos.cifra.procedenciaLegal.map(
            (r) => r.precepto
          )
          expect(preceptosDisjuntos.some((p) => p.includes("19.2.f"))).toBe(
            true
          )
          expect(
            preceptosDisjuntos.some((p) => p.includes("párrafo segundo"))
          ).toBe(true)
          expect(
            preceptosDisjuntos.some((p) => p.includes("párrafo tercero"))
          ).toBe(true)
          expect(
            preceptosDisjuntos.some((p) => p.includes("párrafo cuarto"))
          ).toBe(true)
          expect(preceptosDisjuntos.some((p) => p.includes("art. 11.2"))).toBe(
            true
          )

          // Caso inverso disjunto: discapacidad topada por debajo de movilidad (2.000 € movilidad, 400 € discapacidad).
          const liqInverso = yield* liquidarAnualUnificada({
            declaracion: {
              _tag: "General",
              hechos: {
                ...HECHOS_N024_2025,
                contribuyente: {
                  ...HECHOS_N024_2025.contribuyente,
                  discapacidad: {
                    _tag: "Discapacidad33a64",
                    necesitaAyudaOMovilidadReducida: false,
                  },
                },
                trabajo: {
                  ...HECHOS_N024_2025.trabajo!,
                  rendimientoIntegroCentimos: 3_200_000,
                  movilidadGeografica: conMovilidad,
                  discapacidadTrabajadorActivo: {
                    _tag: "Discapacidad33a64",
                    necesitaAyudaOMovilidadReducida: false,
                  },
                  atribucionIncrementos: {
                    _tag: "PorTrabajo",
                    trabajos: [
                      {
                        rendimientoPrevioCentimos: 200_000,
                        generaMovilidad: true,
                        generaDiscapacidad: false,
                      },
                      {
                        rendimientoPrevioCentimos: 40_000,
                        generaMovilidad: false,
                        generaDiscapacidad: true,
                      },
                    ],
                  },
                },
              },
              pagosACuenta: [],
            },
          })
          const nodoInverso =
            construirGrafoProcedencia(liqInverso).porId[
              "trabajo.gastos_deducibles"
            ]!
          expect(nodoInverso.cifra.centimos).toBe(440_000n)
          expect(
            nodoInverso.cifra.entradas.map((e) => [e.clave, e.centimos])
          ).toEqual([
            ["trabajo.gastos.otrosGastosArt19_2f", 200_000n],
            ["trabajo.gastos.movilidadGeografica", 200_000n],
            ["trabajo.gastos.discapacidadTrabajadorActivo", 40_000n],
          ])

          // Tope conjunto con trabajos solapados (Manual de Renta 2015): 7.800 €, 1.000 € disc. + 800 € mov.+disc. = 2.000 + 1.800 € sin reparto arbitrario entre incrementos.
          const liqSolapado = yield* liquidarAnualUnificada({
            declaracion: {
              _tag: "General",
              hechos: {
                ...HECHOS_N024_2025,
                contribuyente: {
                  ...HECHOS_N024_2025.contribuyente,
                  discapacidad: {
                    _tag: "Discapacidad33a64",
                    necesitaAyudaOMovilidadReducida: false,
                  },
                },
                trabajo: {
                  ...HECHOS_N024_2025.trabajo!,
                  rendimientoIntegroCentimos: 780_000,
                  movilidadGeografica: conMovilidad,
                  discapacidadTrabajadorActivo: {
                    _tag: "Discapacidad33a64",
                    necesitaAyudaOMovilidadReducida: false,
                  },
                  atribucionIncrementos: {
                    _tag: "PorTrabajo",
                    trabajos: [
                      {
                        rendimientoPrevioCentimos: 100_000,
                        generaMovilidad: false,
                        generaDiscapacidad: true,
                      },
                      {
                        rendimientoPrevioCentimos: 80_000,
                        generaMovilidad: true,
                        generaDiscapacidad: true,
                      },
                    ],
                  },
                },
              },
              pagosACuenta: [],
            },
          })
          const nodoSolapado =
            construirGrafoProcedencia(liqSolapado).porId[
              "trabajo.gastos_deducibles"
            ]!
          expect(nodoSolapado.cifra.centimos).toBe(380_000n)
          expect(
            nodoSolapado.cifra.entradas.map((e) => [e.clave, e.centimos])
          ).toEqual([
            ["trabajo.gastos.otrosGastosArt19_2f", 200_000n],
            ["trabajo.gastos.incrementosArt19_2fConjuntos", 180_000n],
          ])
          expect(nodoSolapado.cifra.formula).toContain(
            "mín(mín(2.000,00, 800,00) + mín(3.500,00, 1.800,00), 1.800,00)"
          )

          // Tope global del art. 19.2.f párrafo cuarto: 3.000 € de íntegro con general (2.000) + movilidad (2.000) → 3.000 € conjuntos sin reparto arbitrario.
          const liqTopePrevio = yield* liquidarAnualUnificada({
            declaracion: {
              _tag: "General",
              hechos: {
                ...HECHOS_N024_2025,
                trabajo: {
                  ...HECHOS_N024_2025.trabajo!,
                  rendimientoIntegroCentimos: 300_000,
                  movilidadGeografica: conMovilidad,
                },
              },
              pagosACuenta: [],
            },
          })
          const nodoTopePrevio =
            construirGrafoProcedencia(liqTopePrevio).porId[
              "trabajo.gastos_deducibles"
            ]!
          expect(nodoTopePrevio.cifra.centimos).toBe(300_000n)
          expect(
            nodoTopePrevio.cifra.entradas.map((e) => [e.clave, e.centimos])
          ).toEqual([["trabajo.gastos.otrosGastosArt19_2fLimitados", 300_000n]])
          expect(nodoTopePrevio.cifra.formula).toContain(
            "mín(2.000,00 + 2.000,00, máx(0, 3.000,00))"
          )
        })
      )
  )
})
