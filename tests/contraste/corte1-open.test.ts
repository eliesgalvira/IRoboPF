import { describe, expect, it } from "vitest"

import { COMUNIDADES } from "./adaptador"
import {
  contrastarCaso,
  contrastarSuite,
  type MotorContraste,
} from "./contrastar"
import { informeCorte1 } from "./informe-corte1"
import { diferenciasLineaBase, lineaBase } from "./linea-base"
import {
  coberturaCatalogo,
  juzgar,
  matrizTerminado,
  matrizTerminadoMarkdown,
  type CeldaTerminado,
} from "./matriz-terminado"
import {
  CORTE_CATALOGO,
  empatesMotorCorte1,
  IDENTIDAD_CATALOGO,
  MOTOR_CORTE1,
} from "./motor-corte1"
import { cargarSuites, leerLineaBase, rutaLineaBaseCorte1 } from "./suites"

const enDisco = cargarSuites()
const open = enDisco.find((s) => s.suite.nombre === "renta-web-open")!
const resultados = contrastarSuite(open.suite, MOTOR_CORTE1)
// El mismo motor sin las liquidaciones alternativas: lo que se contrastaría
// si no recalculara los redondeos que la norma no fija.
const MOTOR_SIN_ALTERNATIVAS: MotorContraste = {
  ...MOTOR_CORTE1,
  ejecutar: (caso) => {
    const salida = MOTOR_CORTE1.ejecutar(caso)
    return salida._tag === "Liquidacion"
      ? { ...salida, desempates: [], lecturasNormativas: [] }
      : salida
  },
}
const sinAlternativas = contrastarSuite(open.suite, MOTOR_SIN_ALTERNATIVAS)
const cobertura = await coberturaCatalogo()

describe("liquidarCorte1 frente a Renta WEB Open (verdad)", () => {
  it("reproduce su línea base", () => {
    const comprometida = leerLineaBase(rutaLineaBaseCorte1(open.carpeta))
    expect(
      comprometida,
      "falta linea-base-corte1.json: `bun run contraste:linea-base`"
    ).toBeDefined()
    // Una mejora también falla: revisa el cambio y regenera con `bun run contraste:linea-base`.
    expect(
      diferenciasLineaBase(comprometida ?? {}, lineaBase(resultados))
    ).toEqual([])
  })

  it("en 2018–2020 contrasta la cuota íntegra con la cuota general 0532 y 0533 que acredita Open", () => {
    // Sin base del ahorro, la cuota íntegra (0545, 0546) es la cuota general.
    const conCuota = open.suite.casos.filter(
      (c) => c.trazabilidad!.casillas["0532"] !== undefined
    )
    expect(conCuota).toHaveLength(47)
    for (const caso of conCuota) {
      const { casillas, equivalencias } = caso.trazabilidad!
      expect(caso.esperado, caso.id).toMatchObject({
        cuota_integra_estatal: casillas["0532"],
        cuota_integra_autonomica: casillas["0533"],
      })
      expect(equivalencias, caso.id).toEqual({
        cuota_integra_estatal: "0532",
        cuota_integra_autonomica: "0533",
      })
    }
  })

  it("liquida los 85 casos sin discrepar: cada céntimo de Open sale con otro desempate o con otra lectura de la DA 47.ª.1", () => {
    expect(
      Object.fromEntries(
        Object.entries(Object.groupBy(resultados, (r) => r.veredicto)).map(
          ([veredicto, rs]) => [veredicto, rs!.length]
        )
      )
    ).toEqual({ coincide: 19, empate_pendiente: 49, lectura_pendiente: 17 })
    // Los doce casos que el motor no reproduce con su liquidación principal.
    const doce = Object.fromEntries(
      sinAlternativas
        .filter((r) => r.veredicto === "discrepa")
        .map((r) => [
          r.id,
          resultados
            .find((x) => x.id === r.id)!
            .campos.filter(
              (c) => c.esperado !== null && c.esperado !== c.obtenido
            )
            .map((c) => [c.casilla, c.estado, c.esperado, c.obtenido]),
        ])
    )
    expect(doce).toEqual({
      // 0500 de 2018: el importe de Open sale con cada cuantía al céntimo.
      "open2018-seed20261104-1": [
        ["0500", "lectura_no_fijada", 1338196, 1338197],
      ],
      "open2018-seed20261104-116": [
        ["0500", "lectura_no_fijada", 882601, 882602],
      ],
      "open2018-seed20261104-14": [
        ["0500", "lectura_no_fijada", 690041, 690042],
      ],
      "open2018-seed20261104-148": [
        ["0500", "lectura_no_fijada", 1438345, 1438346],
        ["0532", "lectura_no_fijada", 88751, 88752],
        ["0532+0533", "lectura_no_fijada", 172506, 172507],
      ],
      // Por cuantías, la semidiferencia cae en 1.764,035 y Open la baja.
      "open2018-seed20261104-165": [
        ["0500", "lectura_no_fijada", 688737, 688736],
      ],
      "open2018-seed20261104-53": [
        ["0500", "lectura_no_fijada", 580257, 580258],
        ["0532", "lectura_no_fijada", 2399, 2400],
        ["0532+0533", "lectura_no_fijada", 4672, 4673],
      ],
      // 0532: la escala cae en 3.109,695 o 4.113,255 y Open baja el medio céntimo.
      "open2018-seed20261104-31": [
        ["0532", "empate_otro_desempate", 258244, 258245],
        ["0532+0533", "empate_otro_desempate", 500775, 500776],
      ],
      "open2018-seed20261104-92": [
        ["0532", "empate_otro_desempate", 358600, 358601],
        ["0532+0533", "empate_otro_desempate", 692549, 692550],
      ],
      "open2019-seed20261104-3": [
        ["0500", "empate_otro_desempate", 1276358, 1276357],
      ],
      "open2019-seed20261104-31": [
        ["0532", "empate_otro_desempate", 258244, 258245],
        ["0532+0533", "empate_otro_desempate", 500775, 500776],
      ],
      "open2020-seed20261104-3": [
        ["0500", "empate_otro_desempate", 1276358, 1276357],
      ],
      "open2020-seed20261104-31": [
        ["0532", "empate_otro_desempate", 258244, 258245],
        ["0532+0533", "empate_otro_desempate", 500775, 500776],
      ],
    })
    // La otra lectura solo existe en 2018.
    for (const r of resultados.filter(
      (r) => r.veredicto === "lectura_pendiente"
    )) {
      expect(r.ejercicio, r.id).toBe(2018)
    }
  })

  it("cuenta como empate cada medio céntimo exacto de la traza aunque Open no lo liste", () => {
    const empates = resultados.filter((r) => r.veredicto === "empate_pendiente")
    expect(empates).toHaveLength(49)
    for (const r of empates) {
      expect(
        r.campos.some((c) => c.estado.startsWith("empate_")),
        r.id
      ).toBe(true)
    }
    // Open baja el medio céntimo de 1.236,855 en la reducción del art. 20 y
    // los de 3.109,695 y 4.113,255 en la escala: salen con el otro desempate,
    // no como discrepancia.
    expect(
      Object.fromEntries(
        resultados.flatMap((r) =>
          r.campos
            .filter((c) => c.estado === "empate_otro_desempate")
            .map((c) => [r.id, [c.casilla, c.esperado, c.obtenido]])
        )
      )
    ).toEqual({
      "open2018-seed20261104-31": ["0532+0533", 500775, 500776],
      "open2018-seed20261104-92": ["0532+0533", 692549, 692550],
      "open2019-seed20261104-3": ["0500", 1276358, 1276357],
      "open2019-seed20261104-31": ["0532+0533", 500775, 500776],
      "open2020-seed20261104-3": ["0500", 1276358, 1276357],
      "open2020-seed20261104-31": ["0532+0533", 500775, 500776],
    })
  })

  it("el informe no afirma los 15 campos cuando Open solo fija una parte", () => {
    const informe = informeCorte1({
      suite: open.suite,
      antes: contrastarSuite(open.suite),
      despues: resultados,
      empatesMotor: empatesMotorCorte1(open.suite.casos),
      catalogo: { identidad: IDENTIDAD_CATALOGO, corte: CORTE_CATALOGO },
    })
    expect(informe).not.toContain("15 campos")
    expect(informe).toContain(
      "- Al céntimo en todos los campos comparados: 0 → 19 de 85.\n- Campos comparados en los casos que coinciden (oráculo y motor con importe): 9 de 15 en 13; 4 de 15 en 1; 1 de 15 en 5."
    )
    // Open no declara empates: los 49 pendientes salen de la traza del motor.
    expect(informe).not.toContain("que declara el oráculo")
    expect(informe).toContain(
      "- Empates de medio céntimo pendientes: 49, todos de la traza del motor (`alternativas`); el oráculo no declara ninguno; en 43 el motor da el importe del oráculo (½ hacia arriba)."
    )
    expect(informe).toContain(
      "- Dependen de una lectura de la norma que su texto no fija (la reducción mixta de 2018 con cada cuantía de la DA 47.ª.1 LIRPF al céntimo o sin redondeos intermedios): 17; en 11 el oráculo da el importe de la lectura principal, sin redondeos intermedios. Tampoco cuentan como acierto.\n- Discrepancias: 0 → 0."
    )
  })

  it("sin las alternativas, los doce casos de Open discrepan: clasifica diez con la hipótesis de redondeo que los reproduce, deja sin clasificar los dos del perfil 3, conserva arrastres y rechaza contraejemplos", () => {
    const discrepantes = sinAlternativas.filter(
      (r) => r.veredicto === "discrepa"
    )
    expect(discrepantes).toHaveLength(12)

    const porCaso = Object.fromEntries(
      discrepantes.map((r) => [
        r.id,
        r.campos
          .filter((c) => c.estado === "discrepa")
          .map((c) => ({
            casilla: c.casilla,
            delta: c.delta,
            arrastre: c.arrastre,
            clasificacion: c.clasificacion ?? null,
            medioCentimo: c.evidenciaRedondeo?.medioCentimoExacto ?? null,
          })),
      ])
    )
    expect(porCaso).toEqual({
      "open2018-seed20261104-1": [
        {
          casilla: "0500",
          delta: 1,
          arrastre: false,
          clasificacion: "redondeo-por-cuantias-open",
          medioCentimo: "618.445",
        },
      ],
      "open2018-seed20261104-116": [
        {
          casilla: "0500",
          delta: 1,
          arrastre: false,
          clasificacion: "redondeo-por-cuantias-open",
          medioCentimo: "1917.295",
        },
      ],
      "open2018-seed20261104-14": [
        {
          casilla: "0500",
          delta: 1,
          arrastre: false,
          clasificacion: "redondeo-por-cuantias-open",
          medioCentimo: "1768.815",
        },
      ],
      "open2018-seed20261104-148": [
        {
          casilla: "0500",
          delta: 1,
          arrastre: false,
          clasificacion: "redondeo-por-cuantias-open",
          medioCentimo: "189.235",
        },
        {
          casilla: "0532",
          delta: 1,
          arrastre: true,
          clasificacion: null,
          medioCentimo: null,
        },
        {
          casilla: "0532+0533",
          delta: 1,
          arrastre: true,
          clasificacion: null,
          medioCentimo: null,
        },
      ],
      "open2018-seed20261104-165": [
        {
          casilla: "0500",
          delta: -1,
          arrastre: false,
          clasificacion: "redondeo-ieee754-open",
          medioCentimo: "1764.035",
        },
      ],
      "open2018-seed20261104-31": [
        {
          casilla: "0532",
          delta: 1,
          arrastre: false,
          clasificacion: "redondeo-ieee754-open",
          medioCentimo: "3109.695",
        },
        {
          casilla: "0532+0533",
          delta: 1,
          arrastre: false,
          clasificacion: "redondeo-ieee754-open",
          medioCentimo: "3109.695",
        },
      ],
      "open2018-seed20261104-53": [
        {
          casilla: "0500",
          delta: 1,
          arrastre: false,
          clasificacion: "redondeo-por-cuantias-open",
          medioCentimo: "1366.635",
        },
        {
          casilla: "0532",
          delta: 1,
          arrastre: true,
          clasificacion: null,
          medioCentimo: null,
        },
        {
          casilla: "0532+0533",
          delta: 1,
          arrastre: true,
          clasificacion: null,
          medioCentimo: null,
        },
      ],
      // Perfil 3 de 2019 y 2020: el medio céntimo del art. 20 que Open baja.
      "open2019-seed20261104-3": [
        {
          casilla: "0500",
          delta: -1,
          arrastre: false,
          clasificacion: null,
          medioCentimo: null,
        },
      ],
      "open2020-seed20261104-3": [
        {
          casilla: "0500",
          delta: -1,
          arrastre: false,
          clasificacion: null,
          medioCentimo: null,
        },
      ],
      "open2018-seed20261104-92": [
        {
          casilla: "0532",
          delta: 1,
          arrastre: false,
          clasificacion: "redondeo-ieee754-open",
          medioCentimo: "4113.255",
        },
        {
          casilla: "0532+0533",
          delta: 1,
          arrastre: false,
          clasificacion: "redondeo-ieee754-open",
          medioCentimo: "4113.255",
        },
      ],
      "open2019-seed20261104-31": [
        {
          casilla: "0532",
          delta: 1,
          arrastre: false,
          clasificacion: "redondeo-ieee754-open",
          medioCentimo: "3109.695",
        },
        {
          casilla: "0532+0533",
          delta: 1,
          arrastre: false,
          clasificacion: "redondeo-ieee754-open",
          medioCentimo: "3109.695",
        },
      ],
      "open2020-seed20261104-31": [
        {
          casilla: "0532",
          delta: 1,
          arrastre: false,
          clasificacion: "redondeo-ieee754-open",
          medioCentimo: "3109.695",
        },
        {
          casilla: "0532+0533",
          delta: 1,
          arrastre: false,
          clasificacion: "redondeo-ieee754-open",
          medioCentimo: "3109.695",
        },
      ],
    })

    // Contraejemplo 1: 1 céntimo en Open sin medio céntimo acreditado.
    const casoCoincidente = open.suite.casos.find(
      (c) =>
        sinAlternativas.find((r) => r.id === c.id)?.veredicto === "coincide" &&
        c.esperado.cuota_integra_estatal !== undefined &&
        c.esperado.cuota_integra_estatal !== null
    )!
    const contraejemploSinMedioCentimo = contrastarCaso(
      {
        ...casoCoincidente,
        esperado: {
          ...casoCoincidente.esperado,
          cuota_integra_estatal:
            casoCoincidente.esperado.cuota_integra_estatal! - 1,
        },
      },
      open.suite.modelo100[String(casoCoincidente.ejercicio)],
      MOTOR_SIN_ALTERNATIVAS
    )
    const campoSinMedioCentimo = contraejemploSinMedioCentimo.campos.find(
      (c) => c.campo === "cuota_integra_estatal"
    )
    expect(campoSinMedioCentimo).toMatchObject({
      estado: "discrepa",
      delta: 1,
      arrastre: false,
    })
    expect(campoSinMedioCentimo?.clasificacion).toBeUndefined()

    // Contraejemplo 2: mismo caso con medio céntimo, pero sin origen Open (banco).
    const caso31 = open.suite.casos.find(
      (c) => c.id === "open2018-seed20261104-31"
    )!
    const casoSinOrigenOpen = { ...caso31 }
    delete (casoSinOrigenOpen as { trazabilidad?: unknown }).trazabilidad
    const contraejemploSinOpen = contrastarCaso(
      casoSinOrigenOpen,
      open.suite.modelo100["2018"],
      MOTOR_SIN_ALTERNATIVAS
    )
    const campoSinOpen = contraejemploSinOpen.campos.find(
      (c) => c.campo === "cuota_integra_estatal"
    )
    expect(campoSinOpen).toMatchObject({
      estado: "discrepa",
      delta: 1,
    })
    expect(campoSinOpen?.clasificacion).toBeUndefined()

    // Contraejemplo 3: diferencia de 2 céntimos aunque haya medio céntimo en Open.
    const contraejemploDosCentimos = contrastarCaso(
      {
        ...caso31,
        esperado: {
          ...caso31.esperado,
          cuota_integra_estatal: caso31.esperado.cuota_integra_estatal! - 1,
        },
      },
      open.suite.modelo100["2018"],
      MOTOR_SIN_ALTERNATIVAS
    )
    const campoDosCentimos = contraejemploDosCentimos.campos.find(
      (c) => c.campo === "cuota_integra_estatal"
    )
    expect(campoDosCentimos).toMatchObject({
      estado: "discrepa",
      delta: 2,
    })
    expect(campoDosCentimos?.clasificacion).toBeUndefined()
  })

  it("los C300 llevan sindicato y colegio profesional hasta la base liquidable", () => {
    const c300 = resultados.filter((r) => r.categoria === "c300-territorios")
    expect(c300).toHaveLength(5)
    for (const r of c300) {
      expect(
        r.campos.find((c) => c.campo === "base_liquidable_general"),
        r.id
      ).toMatchObject({ estado: "coincide", obtenido: 2044672 })
    }
  })
})

describe("matriz de terminado juzgada con liquidarCorte1", () => {
  const matriz = matrizTerminado({
    cobertura,
    suites: enDisco.map(({ suite }) => ({
      suite,
      resultados: contrastarSuite(suite, MOTOR_CORTE1),
    })),
  })

  it("no pone ninguna celda en rojo y Madrid 2018-2020 señala los casos que dependen del redondeo", () => {
    expect(matriz.resumen).toEqual({
      verde_open: 39,
      verde_casilla: 649,
      pendiente: 332,
      sin_cobertura: 0,
      rojo: 0,
    })
    const trabajoPorEstado = Object.fromEntries(
      ["verde_open", "verde_casilla", "pendiente", "sin_cobertura", "rojo"].map(
        (estado) => [
          estado,
          matriz.celdas.filter(
            (c) => c.componente === "trabajo" && c.estado === estado
          ).length,
        ]
      )
    )
    expect(trabajoPorEstado).toEqual({
      verde_open: 17,
      verde_casilla: 216,
      pendiente: 22,
      sin_cobertura: 0,
      rojo: 0,
    })
    // Otros casos de Open sin redondeo en duda acreditan estas celdas; los
    // diez céntimos siguen a la vista como pendientes, nunca como acierto.
    const madrid = (ejercicio: number, componente: string) =>
      matriz.celdas.find(
        (c) =>
          c.ejercicio === ejercicio &&
          c.territorio === "madrid" &&
          c.componente === componente
      )!
    const pendientes = (celda: CeldaTerminado) =>
      celda.pendientesOpen.flatMap((causa) =>
        causa._tag === "LecturaNoFijada" || causa._tag === "EmpateMedioCentimo"
          ? [`${causa._tag} ${causa.caso} ${causa.campo}`]
          : []
      )
    const lectura2018 = ["1", "116", "14", "148", "165", "53"].map(
      (id) =>
        `LecturaNoFijada open2018-seed20261104-${id} base_liquidable_general`
    )
    const trabajo2018 = madrid(2018, "trabajo")
    expect(trabajo2018.estado).toBe("verde_open")
    expect(pendientes(trabajo2018)).toEqual(expect.arrayContaining(lectura2018))
    const cuota = (id: string) => [
      `EmpateMedioCentimo ${id} cuota_integra_estatal`,
      `EmpateMedioCentimo ${id} cuota_integra_total`,
    ]
    for (const [ejercicio, ids] of [
      [2018, ["open2018-seed20261104-31", "open2018-seed20261104-92"]],
      [2019, ["open2019-seed20261104-31"]],
      [2020, ["open2020-seed20261104-31"]],
    ] as const) {
      for (const componente of ["escala-general", "minimos"]) {
        const celda = madrid(ejercicio, componente)
        expect(celda.estado, `${ejercicio} ${componente}`).toBe("verde_open")
        expect(pendientes(celda)).toEqual(
          expect.arrayContaining(ids.flatMap(cuota))
        )
      }
    }
  })

  it("ningún caso de Open desaparece: decide su celda, queda pendiente o es evidencia", () => {
    const porId = new Map(resultados.map((r) => [r.id, r]))
    const mencionados = (celda: CeldaTerminado) =>
      new Set(
        [...celda.causas, ...celda.pendientesOpen, ...celda.evidencias].flatMap(
          (c) => ("caso" in c ? [c.caso] : [])
        )
      )
    for (const caso of open.suite.casos) {
      const celdas = matriz.celdas.filter(
        (c) =>
          c.ejercicio === caso.ejercicio &&
          c.territorio === COMUNIDADES[caso.territorio] &&
          ["trabajo", "escala-general", "minimos"].includes(c.componente)
      )
      expect(celdas, caso.id).toHaveLength(3)
      for (const celda of celdas) {
        // Un caso en verde en una celda roja por otro caso no la decide,
        // aunque discrepe en otro componente.
        const coincideEnRoja =
          celda.estado === "rojo" &&
          juzgar(porId.get(caso.id)!, caso, celda.componente, {
            suite: open.suite.nombre,
            rol: open.suite.oraculo.rol,
            caso: caso.id,
          })._tag === "Verde"
        expect(
          coincideEnRoja || mencionados(celda).has(caso.id),
          `${caso.id} ${celda.componente}`
        ).toBe(true)
      }
    }
  })
})
