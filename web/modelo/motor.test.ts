// Cada prueba es un punto de entrada de Effect: provee ella misma la capa del catálogo, y el JSON es el texto que pegaría quien usa la web.
// @effect-diagnostics effect/strictEffectProvide:off
// @effect-diagnostics effect/preferSchemaOverJson:off
/**
 * Paridad con el motor: la hoja enseña las cifras del grafo de procedencia
 * sin rehacer ninguna cuenta, y cada entrada de los gastos del trabajo llega
 * a una fila con todas sus citas.
 */
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"

import { CatalogoNormativo } from "@/lib/catalogo/catalogo-normativo"
import type { Residencia } from "@/lib/catalogo/esquema"

import {
  type Caso,
  alternarDespliegue,
  conEjercicio,
  conHechos,
  conResidencia,
  conSupuestoDeCiudad,
  conSalario,
  hechosDe,
} from "./caso"
import { casoDesdeJson, casoInicial } from "./casos"
import { citasDeOrigen } from "./citas"
import { derivadas } from "./derivadas"
import { formatearEuros, formatearPorcentaje } from "./dinero"
import { FILA_CIERRE, FILA_RESULTADO, filasDeLaHoja } from "./hoja"
import { cotizacionEmpresa } from "./coste"
import { liquidarCaso, precargarCotizacion } from "./motor"

const liquidar = Effect.fn("prueba.liquidar")(function* (caso: Caso) {
  const l = yield* liquidarCaso(caso).pipe(
    Effect.provide(CatalogoNormativo.layer)
  )
  if (l._tag !== "Liquidada")
    return yield* Effect.die(
      new Error(`${l.motivo.codigo}: ${JSON.stringify(l.motivo.campos)}`)
    )
  return { ...l, filas: filasDeLaHoja(l.grafo, l.casoEfectivo) }
})

const GASTOS = "trabajo.gastos_deducibles"

/** El caso tal como lo lee la web al pegarlo en JSON: sin precargas. */
const desdeTexto = (texto: string): Caso => {
  const leido = casoDesdeJson(texto)
  if (leido._tag !== "Leido") throw new Error(JSON.stringify(leido))
  return leido.caso
}
const desdeJson = (caso: Caso): Caso => desdeTexto(JSON.stringify(caso.entrada))

const intereses = (centimos: number) => [
  {
    rendimientoIntegroCentimos: centimos,
    gastosDeduciblesCentimos: 0,
    origen: { _tag: "CesionCapitales" as const, entidadVinculada: false },
    obtenidoEnCeutaMelilla: false,
  },
]

/** El mismo caso, escrito en el JSON de `irobopf liquidar` y leído como lo lee la web. */
const porJson = (
  caso: Caso,
  cambiar: (
    trabajo: NonNullable<ReturnType<typeof hechosDe>["trabajo"]>
  ) => object
): Caso => {
  const h = hechosDe(caso.entrada)
  const entrada = {
    ...caso.entrada,
    declaracion: {
      ...caso.entrada.declaracion,
      hechos: { ...h, trabajo: cambiar(h.trabajo!) },
    },
  }
  const leido = casoDesdeJson(JSON.stringify(entrada))
  if (leido._tag === "NoLeido") throw new Error(JSON.stringify(leido.motivo))
  return leido.caso
}

describe("paridad con el motor", () => {
  it.effect(
    "sueldo de 28.000 € en Madrid: cuota resultante, resultado y cifras del pie",
    () =>
      Effect.gen(function* () {
        const l = yield* liquidar(casoInicial("sueldo"))
        expect(l.grafo.porId[FILA_CIERRE]?.cifra.centimos).toBe(407_971n)
        const resultado = l.filas.find((f) => f.clave === FILA_RESULTADO)
        expect(resultado?.centimos).toBe(-28_549n)
        expect(resultado?.etiqueta).toBe("A devolver")
        const d = derivadas(l.grafo, l.casoEfectivo, l.marginal)
        expect(
          d.efectivo._tag === "Calculada" &&
            d.efectivo.valor._tag === "Porcentaje" &&
            formatearPorcentaje(d.efectivo.valor.exacto)
        ).toBe("14,57\u202f%")
        expect(
          d.neto._tag === "Calculada" &&
            d.neto.valor._tag === "Euros" &&
            formatearEuros(d.neto.valor.centimos)
        ).toBe("22.105,89")
      })
  )

  it.effect("arquitecto técnico en estimación directa: a devolver 426,43", () =>
    Effect.gen(function* () {
      const l = yield* liquidar(casoInicial("arquitecto-tecnico"))
      expect(l.filas.find((f) => f.clave === FILA_RESULTADO)?.centimos).toBe(
        -42_643n
      )
      // Paga 600 € de seguro de enfermedad y la ley le deja deducir 500 €:
      // con lo deducible el neto saldría 100 € más alto de lo que cobra.
      const d = derivadas(l.grafo, l.casoEfectivo, l.marginal)
      expect(d.neto._tag).toBe("NoDisponible")
      expect(d.efectivo._tag).toBe("Calculada")
    })
  )

  it.effect(
    "actividad creada en la hoja: el neto resta los gastos y las cuotas que se pagan",
    () =>
      Effect.gen(function* () {
        const l = yield* liquidar(
          alternarDespliegue(casoInicial("sueldo"), "actividad")
        )
        const d = derivadas(l.grafo, l.casoEfectivo, l.marginal)
        // 28.000 + 26.000 − 1.814,40 − (5.200 + 3.444) − 9.096,42 de cuota.
        expect(
          d.neto._tag === "Calculada" &&
            d.neto.valor._tag === "Euros" &&
            d.neto.valor.centimos
        ).toBe(3_444_518n)
      })
  )

  it.effect(
    "difícil justificación de 2023: el 7 % de la DA 56.ª, sin el pasaje sellado del 5 %",
    () =>
      Effect.gen(function* () {
        const l = yield* liquidar(
          conEjercicio(
            alternarDespliegue(casoInicial("sueldo"), "actividad"),
            2023
          )
        )
        const cifra = l.grafo.porId["actividad.dificil_justificacion"]?.cifra
        // 26.000 − 5.200 − 3.444 = 17.356 de rendimiento previo, al 7 %.
        expect(cifra?.centimos).toBe(121_492n)
        expect(cifra?.formula.startsWith("7 %")).toBe(true)
        expect(cifra?.procedenciaLegal.map((c) => c.idPasaje)).toEqual([
          null,
          null,
        ])
        expect(
          cifra?.procedenciaLegal.some((c) => c.precepto.includes("DA 56.ª"))
        ).toBe(true)
      })
  )

  const sindical = casoInicial("sindical")
  const dosEmpleos = casoInicial("dos-empleos")
  const conMovilidad = hechosDe(dosEmpleos.entrada).trabajo!.movilidadGeografica

  const ejemplos = [
    {
      nombre: "cuotas sindicales (Desglosado)",
      caso: sindical,
      total: 210_000n,
      entradas: [
        ["trabajo.gastos.cuotasSindicalesCentimos", 10_000n],
        ["trabajo.gastos.otrosGastosArt19_2f", 200_000n],
      ],
    },
    {
      nombre: "dos empleos con movilidad y discapacidad (PorTrabajo)",
      caso: dosEmpleos,
      total: 560_000n,
      entradas: [
        ["trabajo.gastos.otrosGastosArt19_2f", 200_000n],
        ["trabajo.gastos.movilidadGeografica", 10_000n],
        ["trabajo.gastos.discapacidadTrabajadorActivo", 350_000n],
      ],
    },
    {
      nombre: "incrementos solapados desde JSON (GeneralEIncrementosConjuntos)",
      caso: porJson(dosEmpleos, (t) => ({
        ...t,
        rendimientoIntegroCentimos: 780_000,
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
      })),
      total: 380_000n,
      entradas: [
        ["trabajo.gastos.otrosGastosArt19_2f", 200_000n],
        ["trabajo.gastos.incrementosArt19_2fConjuntos", 180_000n],
      ],
    },
    {
      nombre:
        "tope del rendimiento previo desde JSON (ConjuntoLimitadoPorRendimientoPrevio)",
      caso: porJson(sindical, (t) => ({
        ...t,
        rendimientoIntegroCentimos: 300_000,
        movilidadGeografica: conMovilidad,
        gastos: {
          ...hechosDe(sindical.entrada).trabajo!.gastos,
          cuotasSindicalesCentimos: 0,
        },
      })),
      total: 300_000n,
      entradas: [["trabajo.gastos.otrosGastosArt19_2fLimitados", 300_000n]],
    },
  ] as const
  for (const { nombre, caso, total, entradas } of ejemplos) {
    it.effect(
      `gastos del trabajo, ${nombre}: una fila por entrada y todas las citas`,
      () =>
        Effect.gen(function* () {
          const l = yield* liquidar(caso)
          const nodo = l.grafo.porId[GASTOS]!
          expect(nodo.cifra.centimos).toBe(total)
          const conImporte = nodo.cifra.entradas.filter(
            (e) => e.centimos !== null && e.centimos !== 0n
          )
          expect(conImporte.map((e) => [e.clave, e.centimos])).toEqual(entradas)

          const filas = l.filas.filter(
            (f) =>
              f.grupo === "trabajo" &&
              f.operador === "−" &&
              f.clave !== "trabajo.reduccion_art20"
          )
          const importes = filas
            .filter((f) => f.centimos !== 0n)
            .map((f) => f.centimos)
          expect(importes).toEqual(entradas.map(([, c]) => c))
          expect(filas.reduce((s, f) => s + f.centimos, 0n)).toBe(total)

          expect(nodo.cifra.procedenciaLegal.length).toBeGreaterThan(0)
          expect(citasDeOrigen(GASTOS, l.grafo, l.precargas, null)).toEqual(
            nodo.cifra.procedenciaLegal
          )
        })
    )
  }
})

describe("Ceuta y Melilla", () => {
  // Elegir la ciudad en el menú da por hecho el trabajo allí: 60 % de la cuota
  // que le corresponde desde 2018 (4.927,80 € de cuota íntegra en Ceuta). Volver
  // a la península lo quita.
  it.effect(
    "30.000 € en 2025: la deducción entra al elegir la ciudad y sale al dejarla",
    () =>
      Effect.gen(function* () {
        const madrid = conSalario(casoInicial("sueldo"), 3_000_000n)
        const cuota = (caso: Caso) =>
          liquidar(caso).pipe(
            Effect.map((l) => l.liquidacion.cuotaLiquidaTotalCentimos)
          )
        const ceuta = conResidencia(madrid, "ceuta")
        expect([
          yield* cuota(ceuta),
          yield* cuota(conResidencia(ceuta, "melilla")),
          yield* cuota(conResidencia(ceuta, "madrid")),
          yield* cuota(madrid),
        ]).toEqual([197_112, 197_112, 459_969, 459_969])
      })
  )

  it.effect(
    "la elección vale desde la otra ciudad, conserva como no residente un alquiler de allí y no supone la actividad",
    () =>
      Effect.gen(function* () {
        const cuota = (caso: Caso) =>
          liquidar(caso).pipe(
            Effect.map((l) => l.liquidacion.cuotaLiquidaTotalCentimos)
          )
        // Un JSON de Ceuta sin el supuesto: elegir Melilla lo aplica.
        const ceutaSinSupuesto = conHechos(
          conSalario(casoInicial("sueldo"), 3_000_000n),
          (h) => ({ ...h, residencia: "ceuta" })
        )
        // 30.000 € de alquiler de un piso de Ceuta, sin sueldo.
        const alquilerEnCeuta = (
          residencia: Residencia,
          ceutaMelilla: "Residente" | "NoResidente"
        ) =>
          conHechos(casoInicial("sueldo"), (h) => ({
            ...h,
            residencia,
            trabajo: null,
            ceutaMelilla: { _tag: ceutaMelilla },
            capitalInmobiliario: [
              {
                _tag: "Neto",
                rendimientoNetoCentimos: 3_000_000,
                irregularConReduccionCentimos: 0,
                obtenidoEnCeutaMelilla: true,
              },
            ],
          }))
        const noResidente = yield* cuota(
          alquilerEnCeuta("madrid", "NoResidente")
        )
        expect([
          yield* cuota(conResidencia(ceutaSinSupuesto, "melilla")),
          yield* cuota(
            conResidencia(alquilerEnCeuta("ceuta", "Residente"), "madrid")
          ),
          // El estudio del arquitecto técnico sigue fuera: sin deducción.
          yield* cuota(
            conResidencia(casoInicial("arquitecto-tecnico"), "ceuta")
          ),
        ]).toEqual([197_112, noResidente, 563_968])
      })
  )

  it.effect(
    "entre las dos ciudades sigue la residencia del caso, e ir y volver sin rentas de allí deja el caso como estaba",
    () =>
      Effect.gen(function* () {
        const cuota = (caso: Caso) =>
          liquidar(caso).pipe(
            Effect.map((l) => l.liquidacion.cuotaLiquidaTotalCentimos)
          )
        // Ceuta tres años: sueldo de allí de 32.000 € e intereses de fuera de 10.000 €.
        const ceuta = desdeJson(
          conHechos(conSalario(casoInicial("sueldo"), 3_200_000n), (h) => ({
            ...h,
            residencia: "ceuta",
            ceutaMelilla: {
              _tag: "ResidenteTresAnios",
              fueraCentimos: { general: 0, ahorro: 1_000_000 },
              importeNetoObtenidoEnCiudadCentimos: 3_000_000,
            },
            trabajo:
              h.trabajo === null
                ? null
                : { ...h.trabajo, obtenidoEnCeutaMelilla: true },
            capitalMobiliario: intereses(1_000_000),
          }))
        )
        // Madrid con deducciones del art. 68 ya liquidadas, y un JSON de actividad sin su origen.
        const madrid = desdeJson(
          conHechos(casoInicial("sueldo"), (h) => ({
            ...h,
            deduccionesEstatales: {
              ajenas: {
                articulo68EstatalCentimos: 5_000,
                articulo68AutonomicaCentimos: 5_000,
                autonomicasCentimos: 0,
              },
            },
          }))
        )
        const arquitectoTecnico = desdeTexto(
          JSON.stringify(casoInicial("arquitecto-tecnico").entrada).replace(
            '"obtenidaEnCeutaMelilla":false,',
            ""
          )
        )
        const idaYVuelta = (caso: Caso) =>
          conResidencia(conResidencia(caso, "ceuta"), "madrid")
        expect([
          yield* cuota(ceuta),
          yield* cuota(conResidencia(ceuta, "melilla")),
          yield* cuota(madrid),
          yield* cuota(idaYVuelta(madrid)),
          yield* cuota(arquitectoTecnico),
          yield* cuota(idaYVuelta(arquitectoTecnico)),
        ]).toEqual([323_640, 323_640, 448_412, 448_412, 525_936, 525_936])
      })
  )
})

describe("deducciones autonómicas de 2025 con la liquidación entera", () => {
  const sinPendientes = {
    perdidasGeneral: [],
    rendimientosAhorroNegativos: [],
    perdidasAhorro: [],
  }
  // Base liquidable general negativa de 5.000 € de 2024: rebaja la 0505, no la 0500.
  const pendientesBases = {
    compensacion: sinPendientes,
    basesLiquidablesGeneralesNegativas: [
      { anioOrigen: 2024, importeCentimos: 500_000 },
    ],
  }
  const solicitar = (
    residencia: Residencia,
    salario: bigint,
    edad: number,
    solicitud: NonNullable<
      ReturnType<typeof hechosDe>["deduccionesAutonomicas2025"]
    >[number],
    otros: Partial<ReturnType<typeof hechosDe>> = {}
  ) =>
    desdeJson(
      conHechos(conSalario(casoInicial("sueldo"), salario), (h) => ({
        ...h,
        residencia,
        contribuyente: { ...h.contribuyente, edad },
        deduccionesAutonomicas2025: [solicitud],
        ...otros,
      }))
    )

  it.effect(
    "Aragón y Valencia con bases negativas pendientes, Asturias por la edad y Extremadura con otras rentas",
    () =>
      Effect.gen(function* () {
        const resultado = (caso: Caso) =>
          liquidar(caso).pipe(
            Effect.map((l) => [
              l.liquidacion.corte1.deduccionesAutonomicas2025[0]!
                .derechoCentimos,
              l.liquidacion.cuotaLiquidaTotalCentimos,
            ])
          )
        expect([
          yield* resultado(
            solicitar(
              "aragon",
              3_800_000n,
              40,
              { codigo: "aragon_residencia_determinados_municipios" },
              { pendientesBases }
            )
          ),
          yield* resultado(
            solicitar(
              "comunitat-valenciana",
              3_300_000n,
              50,
              { codigo: "valenciana_ascendientes_mayores_discapacidad" },
              {
                pendientesBases,
                ascendientes: [
                  {
                    edad: 80,
                    discapacidad: { _tag: "SinDiscapacidad" },
                    rentasAnualesExcluidasExentasCentimos: 0,
                    presentaDeclaracionConRentasSuperioresA1800: false,
                    titulares: 1,
                    diasConvivencia: 365,
                    fallecimiento: null,
                  },
                ],
              }
            )
          ),
          yield* resultado(
            solicitar("asturias", 2_800_000n, 30, {
              codigo: "asturias_arrendamiento_vivienda_habitual",
              baseCentimos: 600_000,
              titularesConDerecho: 3,
            })
          ),
          yield* resultado(
            solicitar(
              "extremadura",
              1_200_000n,
              40,
              { codigo: "extremadura_trabajo_dependiente" },
              { capitalMobiliario: intereses(1_000_000) }
            )
          ),
        ]).toEqual([
          [0n, 636_514],
          [0n, 429_135],
          [50_000n, 431_840],
          [0n, 275_875],
        ])
      })
  )
})

describe("Ceuta y Melilla en el menú", () => {
  it("la opción marcada anuncia el empleo allí solo si el caso es residente con ese empleo", () => {
    const ceuta = conResidencia(casoInicial("sueldo"), "ceuta")
    const sinResidencia = conHechos(ceuta, (h) => ({
      ...h,
      ceutaMelilla: null,
    }))
    expect([
      conSupuestoDeCiudad(ceuta),
      conSupuestoDeCiudad(sinResidencia),
    ]).toEqual([true, false])
  })
})

describe("base máxima de cotización de 2018", () => {
  // 7 × 3.751,20 + 5 × 3.803,70 = 45.276,90 €: el tope subió en agosto.
  it("50.000 € cotizan por 45.276,90: 6,35 % del trabajador y 31,4 % de la empresa", () => {
    expect([
      precargarCotizacion(5_000_000n, 2018).centimos,
      cotizacionEmpresa(5_000_000n, 2018).centimos,
      precargarCotizacion(5_000_000n, 2017).centimos,
    ]).toEqual([287_508n, 1_421_695n, 285_841n])
  })

  it("45.150 € en doce pagas iguales: el tope de enero a julio corta, el de agosto no", () => {
    // 7 × 3.751,20 + 5 × 3.762,50 = 45.070,90 € de base.
    expect([
      precargarCotizacion(4_515_000n, 2018).centimos,
      cotizacionEmpresa(4_515_000n, 2018).centimos,
    ]).toEqual([286_200n, 1_415_226n])
  })
})

describe("deducciones autonómicas en la lente", () => {
  const conAutonomicas = (cambios: object, residencia: Residencia = "madrid") =>
    conHechos(casoInicial("sueldo"), (h) => ({
      ...h,
      residencia,
      contribuyente: { ...h.contribuyente, edad: 50 },
      ...cambios,
    }))
  const entradas = (caso: Caso) =>
    liquidar(caso).pipe(
      Effect.map((l) =>
        l.grafo.porId["deducciones.autonomica_total"]!.cifra.entradas.map(
          (e) => [e.clave, e.centimos, e.valor] as const
        )
      )
    )

  it.effect(
    "cada deducción dice su importe y por qué, también si es cero",
    () =>
      Effect.gen(function* () {
        const alquiler = yield* entradas(
          conAutonomicas({
            deduccionesAutonomicas2025: [
              {
                codigo: "madrid_arrendamiento_vivienda_habitual",
                baseCentimos: 900_000,
              },
            ],
          })
        )
        // Sin céntimos, la lente enseña el texto: el porqué y que es el derecho.
        expect(alquiler.at(-1)).toEqual([
          "deducciones.autonomicas2025.madrid_arrendamiento_vivienda_habitual",
          null,
          "derecho: edad (50) >= 40 años → 0,00 €",
        ])
        const global = yield* entradas(
          conAutonomicas({
            deduccionesEstatales: {
              ajenas: {
                articulo68EstatalCentimos: 0,
                articulo68AutonomicaCentimos: 0,
                autonomicasCentimos: 144_340,
              },
            },
          })
        )
        expect(global.at(-1)).toEqual([
          "deducciones.autonomicasAjenas",
          144_340n,
          "1443.40 EUR",
        ])
      })
  )

  it.effect("una ficha que el motor no calcula es una regla pendiente", () =>
    Effect.gen(function* () {
      const l = yield* liquidarCaso(
        conAutonomicas({
          deduccionesAutonomicas2025: [{ codigo: "madrid_gastos_educativos" }],
        })
      ).pipe(Effect.provide(CatalogoNormativo.layer))
      expect(l._tag === "NoLiquidada" && l.motivo.codigo).toBe(
        "ReglaPendienteCorte1"
      )
    })
  )
})
