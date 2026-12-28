// Segundo recorrido facsímil verificable BOE: Madrid 2018 · casilla 0532
// (Orden HAC/277/2019, BOE-A-2019-3563, y art. 63 LIRPF, BOE-A-2006-20764).
// @effect-diagnostics effect/strictEffectProvide:off
import { describe, expect, it } from "@effect/vitest"
import { Effect, Result } from "effect"

import { leerJsonEstricto } from "../lib/procedencia/json-estricto"
import manifiestoJson from "../lib/procedencia/manifiesto.json"
import { ejecutarPuerta } from "../lib/procedencia/puerta"
import type { Informe } from "../lib/procedencia/verificador"
import {
  artefactosSellados,
  capaEnMemoria,
  conByteCambiado,
  originalesDelAlmacen,
  renderizador,
} from "./helpers/procedencia"

const PASO = "modelo-100.2018.casilla-0532.open2018-31"
const PDF_2018 =
  "1a6a8de5651202052e7e0fe4e099d5c4420dd424c30755a0684566e9df6ad0b6"
const XML_A63 =
  "0f2c66867d3f7cfda7a02358adaac5e8e595109e83f6396e227e007b77ecca58"
const PNG_2018 =
  "facsimiles/116869ccc44f5716baf5a02b4d8fa6f009667817cfac8c2d64ae922842d780a7.png"
const FRAGMENTO_A63 =
  "facsimiles/f65b0e036b201cb97340380f431baf528d6e0c7447f7675d2ec4029fcbcee4fd.xml"
const FICHA = `fichas/${PASO}.json`

const wasm = renderizador()
const originales = originalesDelAlmacen(
  Object.keys(manifiestoJson.documentos)
)

const puerta = (
  artefactos: ReadonlyMap<string, Uint8Array>,
  conOriginales: ReadonlyMap<string, Uint8Array> | null = null
) =>
  ejecutarPuerta().pipe(
    Effect.provide(
      capaEnMemoria({
        artefactos,
        originales: conOriginales,
        renderizador: wasm,
      })
    )
  )

const hallazgos = (informe: Informe) =>
  informe.hallazgos.map(({ codigo, entidad }) => `${codigo} ${entidad}`)

const texto = (bytes: Uint8Array) => new TextDecoder().decode(bytes)

describe("procedencia del corte Madrid 2018 · casilla 0532", () => {
  it.effect(
    "sella la ficha de la casilla 0532 con su huella exacta y detecta alteraciones en sus facsímiles",
    () =>
      Effect.gen(function* () {
        const informe = yield* puerta(artefactosSellados())
        expect(hallazgos(informe)).toEqual([])
        expect(informe.modo).toBe("sellado")
        expect(informe.pasos[PASO]).toBe("incompleto")

        const ficha = Result.getOrThrow(
          leerJsonEstricto(texto(artefactosSellados().get(FICHA)!))
        ) as {
          huella: string
          ruta: string
          verificacion: { resultado: string }
        }
        expect(ficha.huella).toBe(informe.huellas[PASO])
        expect(ficha.ruta).toBe(
          `/procedencia/modelo-100/2018/casilla-0532/${informe.huellas[PASO]}`
        )
        expect(ficha.verificacion.resultado).toBe("pendiente")

        for (const [ruta, facsimil] of [
          [PNG_2018, "facsimil:boe-a-2019-3563.p35.general"],
          [FRAGMENTO_A63, "facsimil:boe-a-2006-20764.a63.v2015"],
        ] as const) {
          const artefactos = artefactosSellados()
          artefactos.set(ruta, conByteCambiado(artefactos.get(ruta)!, 100))
          expect(hallazgos(yield* puerta(artefactos))).toContain(
            `huella-distinta ${facsimil}`
          )
        }
      })
  )

  it.effect.skipIf(originales === null)(
    "con los originales BOE: verifica todos los documentos, facsímiles y pasajes y mantiene pendiente el empate de 2.582,445 €",
    () =>
      Effect.gen(function* () {
        const completo = yield* puerta(artefactosSellados(), originales)
        expect(hallazgos(completo)).toEqual([])
        expect(completo.modo).toBe("completo")
        expect(Object.keys(completo.documentos)).toHaveLength(
          Object.keys(manifiestoJson.documentos).length
        )
        expect(Object.keys(completo.facsimiles)).toHaveLength(
          Object.keys(manifiestoJson.facsimiles).length
        )
        expect(Object.keys(completo.pasajes)).toHaveLength(
          Object.keys(manifiestoJson.pasajes).length
        )
        expect(new Set(Object.values(completo.documentos))).toEqual(
          new Set(["verificado"])
        )
        expect(new Set(Object.values(completo.facsimiles))).toEqual(
          new Set(["verificado"])
        )
        expect(new Set(Object.values(completo.pasajes))).toEqual(
          new Set(["verificado"])
        )
        expect(completo.pasos[PASO]).toBe("pendiente")

        for (const sha of [PDF_2018, XML_A63]) {
          const alterados = new Map(originales!)
          alterados.set(sha, conByteCambiado(alterados.get(sha)!, 5000))
          expect(
            hallazgos(yield* puerta(artefactosSellados(), alterados))
          ).toContain(`huella-distinta documento:${sha}`)
        }

        // Desplazar la caja de la casilla 0532 hacia abajo lee la línea de tipos medios (0534/0535).
        const artefactos = artefactosSellados()
        const antes = texto(artefactos.get("manifiesto.json")!)
        const despues = antes.replace(
          /"caja":\s*\{\s*"x0":\s*82,\s*"y0":\s*322,\s*"x1":\s*452,\s*"y1":\s*331\s*\}/,
          '"caja": { "x0": 82, "y0": 332, "x1": 452, "y1": 341 }'
        )
        expect(despues).not.toBe(antes)
        artefactos.set("manifiesto.json", new TextEncoder().encode(despues))
        expect(hallazgos(yield* puerta(artefactos, originales))).toContain(
          "literal-distinto pasaje:boe-a-2019-3563.c0532"
        )
      }),
    30_000
  )
})
