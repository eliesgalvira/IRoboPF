// Cada prueba es un punto de entrada de Effect: provee ella misma la capa del catálogo.
// @effect-diagnostics effect/strictEffectProvide:off
/**
 * La cita corta de cada norma que sale en la hoja: rango, número y fecha,
 * sacados del título oficial sin cortarlo a medias.
 */
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"

import { CatalogoNormativo } from "@/lib/catalogo/catalogo-normativo"

import type { IdCaso } from "./caso"
import { casoInicial } from "./casos"
import { liquidarCaso } from "./motor"
import {
  normaCortaDeCita,
  normaDeCita,
  preceptoDeCita,
  textoDelMotor,
} from "./textos"

const CASOS: ReadonlyArray<Exclude<IdCaso, "json">> = [
  "sueldo",
  "familia",
  "plan",
  "arquitecto-tecnico",
  "sindical",
  "dos-empleos",
]

const MESES =
  "enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre"
const TERMINA_EN_FECHA = new RegExp(
  `\\d+/\\d{4},? de \\d{1,2} de (${MESES})( de \\d{4})?$`
)

describe("texto del motor", () => {
  it("las fechas de máquina se escriben como fechas, y sin separadores que la interfaz no usa", () => {
    expect(
      textoDelMotor(
        "En 2024 los parámetros cambian (2024-01-01 a 2024-02-07; 2024-02-08 a 2024-12-31)"
      )
    ).toBe(
      "En 2024 los parámetros cambian (1 de enero de 2024 a 7 de febrero de 2024, 8 de febrero de 2024 a 31 de diciembre de 2024)"
    )
    // Un identificador del BOE no es una fecha.
    expect(textoDelMotor("escala:BOE-A-2006-20764:a63")).toBe(
      "escala:BOE-A-2006-20764:a63"
    )
  })
})

describe("cita corta de una norma", () => {
  it.effect(
    "cada norma con número y fecha se cita por ellos, y el resto entera",
    () =>
      Effect.gen(function* () {
        const citas = new Map<string, string>()
        for (const id of CASOS) {
          const l = yield* liquidarCaso(casoInicial(id)).pipe(
            Effect.provide(CatalogoNormativo.layer)
          )
          if (l._tag !== "Liquidada") continue
          for (const nodo of Object.values(l.grafo.porId))
            for (const cita of nodo?.cifra.procedenciaLegal ?? [])
              citas.set(normaDeCita(cita), normaCortaDeCita(cita))
        }
        expect(citas.size).toBeGreaterThan(3)
        // La orden del modelo del ejercicio no se escribe dos veces, una como norma y otra en el precepto.
        const l = yield* liquidarCaso(casoInicial("sueldo")).pipe(
          Effect.provide(CatalogoNormativo.layer)
        )
        const delModelo =
          l._tag !== "Liquidada"
            ? []
            : Object.values(l.grafo.porId)
                .flatMap((nodo) => nodo?.cifra.procedenciaLegal ?? [])
                .filter((cita) => cita.precepto.includes("Modelo 100 (2025)"))
        expect(delModelo.length).toBeGreaterThan(0)
        for (const cita of delModelo)
          expect(preceptoDeCita(cita)).toBe("Modelo 100 (2025)")
        for (const [completa, corta] of citas) {
          expect(completa.startsWith(corta)).toBe(true)
          if (/^\D+ [A-Z/]*\d+\/\d{4},? de \d/.test(completa))
            expect(corta).toMatch(TERMINA_EN_FECHA)
          else expect(corta).toBe(completa)
        }
        expect(
          citas.get(
            [...citas.keys()].find((t) => t.startsWith("Ley 35/2006")) ?? ""
          )
        ).toBe("Ley 35/2006, de 28 de noviembre")
      })
  )
})
