import { Result } from "effect"
import { describe, expect, it } from "vitest"

import { adaptarCasoCorte1 } from "./adaptador-corte1"
import { contrastarSuite, type Veredicto } from "./contrastar"
import { informeCorte1 } from "./informe-corte1"
import { diferenciasLineaBase, lineaBase } from "./linea-base"
import {
  CORTE_CATALOGO,
  ejecutarCorte1,
  empatesMotorCorte1,
  IDENTIDAD_CATALOGO,
  MOTOR_CORTE1,
} from "./motor-corte1"
import { cargarSuites, leerLineaBase, rutaLineaBaseCorte1 } from "./suites"

const enDisco = cargarSuites().find(
  (s) => s.suite.nombre === "banco-normativo-2026-11-29"
)!
const resultados = contrastarSuite(enDisco.suite, MOTOR_CORTE1)
const corte1 = resultados.filter((r) => r.deducciones.length === 0)

const conVeredicto = (veredicto: Veredicto) =>
  corte1.filter((r) => r.veredicto === veredicto).map((r) => r.id)

describe("liquidarCorte1 frente al banco normativo 2026-11-29", () => {
  it("reproduce su línea base", () => {
    const ruta = rutaLineaBaseCorte1(enDisco.carpeta)
    const comprometida = leerLineaBase(ruta)
    expect(
      comprometida,
      "falta linea-base-corte1.json: `bun run contraste:linea-base`"
    ).toBeDefined()
    // Una mejora también falla: revisa el cambio y regenera con `bun run contraste:linea-base`.
    expect(
      diferenciasLineaBase(comprometida ?? {}, lineaBase(resultados))
    ).toEqual([])
  })

  it("no discrepa en ninguno de los 133 casos del Corte 1", () => {
    expect(corte1).toHaveLength(133)
    expect(conVeredicto("coincide")).toHaveLength(119)
    expect(conVeredicto("empate_pendiente")).toHaveLength(12)
    // 2018: el art. 20 cambia si cada cuantía de la DA 47.ª.1 va al céntimo.
    expect(conVeredicto("lectura_pendiente")).toEqual(["N075"])
    expect(conVeredicto("no_soportado")).toEqual(["N150"])
    expect(conVeredicto("discrepa")).toEqual([])
    expect(conVeredicto("inexpresable")).toEqual([])
    expect(conVeredicto("error_motor")).toEqual([])

    // N024: CLM 2025, íntegro 32.000 €, imponible 30.000 €, plan individual 1.000 €,
    // liquidable 29.000 €, líquidas 2.905,50 € cada una.
    const n024 = corte1.find((r) => r.id === "N024")!
    expect(n024.veredicto).toBe("coincide")
    expect(
      Object.fromEntries(
        n024.campos
          .filter((c) =>
            [
              "base_imponible_general",
              "reducciones_base",
              "base_liquidable_general",
              "cuota_liquida_estatal",
              "cuota_liquida_autonomica",
              "cuota_liquida_total",
            ].includes(c.campo)
          )
          .map((c) => [c.campo, c.obtenido])
      )
    ).toEqual({
      base_imponible_general: 3_000_000,
      reducciones_base: 100_000,
      base_liquidable_general: 2_900_000,
      cuota_liquida_estatal: 290_550,
      cuota_liquida_autonomica: 290_550,
      cuota_liquida_total: 581_100,
    })
  })

  it("en los empates de medio céntimo da el importe del banco", () => {
    const empates = corte1.filter((r) => r.veredicto === "empate_pendiente")
    expect(empates.map((r) => r.id)).toEqual([
      "N003",
      "N019",
      "N028",
      "N044",
      "N083",
      "N091",
      "N094",
      "N099",
      "N107",
      "N132",
      "N139",
      "N140",
    ])
    for (const r of empates) {
      expect(
        r.campos.filter((c) => c.estado === "empate_otro_desempate")
      ).toEqual([])
    }
  })

  it("el informe atribuye al oráculo los empates, porque el banco los declara", () => {
    const informe = informeCorte1({
      suite: enDisco.suite,
      antes: contrastarSuite(enDisco.suite),
      despues: resultados,
      empatesMotor: empatesMotorCorte1(enDisco.suite.casos),
      catalogo: { identidad: IDENTIDAD_CATALOGO, corte: CORTE_CATALOGO },
    })
    expect(informe).toContain(
      "- Empates de medio céntimo que declara el oráculo: 12; en 12 el motor da el importe del oráculo (½ hacia arriba). Con ellos, 131 de 133 casos igualan al oráculo en todos los campos comparados, pero los empates no cuentan como acierto mientras el Modelo 100 no fije el desempate."
    )
  })

  it("el empate de la reducción del art. 20 alcanza la reducción y las dos bases generales", () => {
    for (const id of ["N083", "N091", "N099", "N107"]) {
      const r = corte1.find((x) => x.id === id)!
      expect(
        Object.fromEntries(
          r.campos
            .filter((c) => c.estado !== "coincide")
            .map((c) => [c.campo, [c.estado, c.obtenido, c.admisibles]])
        ),
        id
      ).toEqual({
        reduccion_art20: ["empate_mitad_arriba", 556_499, [556_499, 556_498]],
        base_imponible_general: [
          "empate_mitad_arriba",
          555_002,
          [555_002, 555_003],
        ],
        base_liquidable_general: [
          "empate_mitad_arriba",
          555_002,
          [555_002, 555_003],
        ],
      })
    }
  })

  it("solo falla cerrado en la custodia compartida sin reparto (N150)", () => {
    const causas = Object.groupBy(
      corte1.filter((r) => r.veredicto === "no_soportado"),
      (r) => r.mensajeMotor!.replace(/:.*$/s, "")
    )
    expect(
      Object.fromEntries(
        Object.entries(causas).map(([causa, rs]) => [
          causa,
          rs!.map((r) => r.id),
        ])
      )
    ).toEqual({
      "LiquidacionCorte1NoDeterminada (AnualidadesConMinimoPorDescendientes)": [
        "N150",
      ],
    })
  })
})

describe("liquidarCorte1 sobre los hechos del banco normativo", () => {
  const liquidaciones = enDisco.suite.casos.flatMap((caso) => {
    const adaptacion = adaptarCasoCorte1(caso)
    if (adaptacion._tag === "Inexpresable") return []
    const resultado = ejecutarCorte1(adaptacion.hechos)
    return Result.isSuccess(resultado)
      ? [[caso.id, resultado.success] as const]
      : []
  })

  it("liquida 149 de los 150 casos", () => {
    expect(liquidaciones).toHaveLength(149)
  })

  it("grava aparte las anualidades a hijos sin derecho al mínimo; N150 falla cerrado", () => {
    const regimenes = Object.fromEntries(
      liquidaciones.flatMap(([id, l]) =>
        l.anualidades === null
          ? []
          : [
              [
                id,
                l.anualidades._tag === "EscalaSeparada"
                  ? `${l.hechos.ejercicio}: +${l.anualidades.incrementoMinimoCentimos / 100} €`
                  : l.anualidades.motivo,
              ],
            ]
      )
    )
    expect(regimenes).toEqual({
      N031: "2012: +1600 €",
      N039: "2013: +1600 €",
      N047: "2014: +1600 €",
      N055: "2015: +1980 €",
      N063: "2016: +1980 €",
      N071: "2017: +1980 €",
      N079: "2018: +1980 €",
      N087: "2019: +1980 €",
      N095: "2020: +1980 €",
      N103: "2021: +1980 €",
      N111: "2022: +1980 €",
      N119: "2023: +1980 €",
      N127: "2024: +1980 €",
      N135: "2025: +1980 €",
      N143: "2026: +1980 €",
    })
  })

  it("cada empate de la traza se recalcula a la baja o lo lista el banco", () => {
    const lado = { estatal: "estatal", autonomico: "autonomica" } as const
    const sinVerificar = liquidaciones.flatMap(([id, l]) => {
      const banco = enDisco.suite.casos.find((c) => c.id === id)!.empates
      return l.empates
        .filter((p) => {
          if (l.alternativas.some((a) => a.redondeo.desempate === "mitadAbajo"))
            return false
          if (p.etapa === "trabajo") return true
          const tipo =
            p.etapa === "deduccion-ceuta-melilla"
              ? "Deduccion"
              : p.etapa === "cuota-general" || p.etapa === "cuota-ahorro"
                ? "Escala"
                : null
          return !banco.some(
            (e) =>
              e._tag === tipo &&
              (p.gravamen === null || e.lado === lado[p.gravamen])
          )
        })
        .map((p) => `${id}: ${p.etapa}/${p.id}`)
    })
    expect(sinVerificar).toEqual([])
  })

  it.each(liquidaciones)("%s: las etapas encajan entre sí", (_, l) => {
    for (const gravamen of ["estatal", "autonomico"] as const) {
      // Art. 56.2: el mínimo se reparte una sola vez entre las dos bases.
      expect(l.cuotaGeneral[gravamen].minimoEnBaseGeneral.centimos).toBe(
        l.minimos[gravamen].reparto.general.centimos
      )
      expect(l.cuotasAhorro[gravamen].minimoAhorro.centimos).toBe(
        l.minimos[gravamen].reparto.ahorro.centimos
      )
      expect(l.cuotaIntegra[gravamen].centimos).toBe(
        l.cuotaGeneral[gravamen].cuota.centimos +
          l.cuotasAhorro[gravamen].cuota.centimos
      )
      const deduccionPropia =
        (l.deduccionCeutaMelilla?.parte[gravamen].centimos ?? 0) +
        (gravamen === "autonomico"
          ? l.deduccionesAutonomicas.derechoTotalCentimos +
            (l.hechos.deduccionesEstatales?.ajenas?.autonomicasCentimos ?? 0)
          : 0)
      expect(l.cuotaLiquida[gravamen].centimos).toBe(
        Math.max(0, l.cuotaIntegra[gravamen].centimos - deduccionPropia)
      )
    }
    expect(l.catalogo.identidad).toBe(IDENTIDAD_CATALOGO)
  })
})
