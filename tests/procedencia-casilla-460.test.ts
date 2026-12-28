// Cada prueba da sus propias fuentes de verificación; la del almacén
// incompleto escribe uno de verdad en un directorio temporal.
// @effect-diagnostics effect/strictEffectProvide:off
// @effect-diagnostics effect/nodeBuiltinImport:off
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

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

// Corte vertical Madrid 2013 · AH-03 · casilla 460 (Orden HAP/455/2014, anexo I).
const PASO = "modelo-100.2013.casilla-460.ah-03"
const PDF = "ec8c1557ab68e71b45397bca18f06639e6071340e89c71458a7588ca400e1e23"
const XML = "c50aeaf1831bdf796779da2d09e670498a07c56b61b7d5c96d11fe0f79d2105a"
const PNG =
  "facsimiles/9306d3fa151289753d7d5d34e0c1a48656e043187a5ab52af557fd33e81e957e.png"
const FRAGMENTO =
  "facsimiles/e0dc99e60cf44af3023d709434cd7280710974bbe0ab6617d5ebd2be63e4c0e0.xml"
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

// Manifiesto sellado con un cambio: sobre el texto (para lo que el JSON no
// puede expresar, como una clave repetida) o sobre el objeto leído.
const conTextoDelManifiesto = (cambiar: (manifiesto: string) => string) => {
  const artefactos = artefactosSellados()
  const antes = texto(artefactos.get("manifiesto.json")!)
  const despues = cambiar(antes)
  expect(despues).not.toBe(antes)
  artefactos.set("manifiesto.json", new TextEncoder().encode(despues))
  return artefactos
}

// Vista mínima del manifiesto para las mutaciones de prueba.
interface PasoEditable {
  entidad: string
  titulo: string
  supuesto: unknown
  devengo: string
  entradas: Record<string, unknown>
  operacion: Array<{
    id: string
    descripcion: string
    expresion: string
    resultado: string
    constantes: Array<{ valor: string; literal: string }>
  }>
  cuantizacion: Record<string, unknown> & {
    candidatos: Array<{ regla: string; importe: string }>
  }
  soportes: Array<{ rol: string; pasaje: string; nota: string }>
}

interface ManifiestoEditable {
  documentos: Record<string, Record<string, unknown>>
  pasajes: Record<
    string,
    {
      literal: string
      localizador: { caja?: Record<string, number>; vigenteEn?: string }
    }
  >
  pasos: Record<string, PasoEditable>
}

const conManifiesto = (cambiar: (manifiesto: ManifiestoEditable) => void) =>
  conTextoDelManifiesto((antes) => {
    const manifiesto = JSON.parse(antes) as ManifiestoEditable
    cambiar(manifiesto)
    return JSON.stringify(manifiesto, null, 2)
  })

const paso = (m: ManifiestoEditable) => m.pasos[PASO]!

describe("procedencia del corte Madrid 2013 · casilla 460", () => {
  it.effect(
    "lo sellado se sostiene sin originales, pero nada queda verificado",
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
        }
        expect(ficha.huella).toBe(informe.huellas[PASO])
        expect(ficha.ruta).toBe(
          `/procedencia/modelo-100/2013/casilla-460/${informe.huellas[PASO]}`
        )
      })
  )

  it.effect(
    "un byte cambiado en un facsímil sellado hace fallar la verificación",
    () =>
      Effect.gen(function* () {
        for (const [ruta, facsimil] of [
          [PNG, "facsimil:boe-a-2014-3123.p41.ahorro"],
          [FRAGMENTO, "facsimil:boe-a-2006-20764.a66.v2011"],
        ] as const) {
          const artefactos = artefactosSellados()
          artefactos.set(ruta, conByteCambiado(artefactos.get(ruta)!, 100))
          expect(hallazgos(yield* puerta(artefactos))).toContain(
            `huella-distinta ${facsimil}`
          )
        }
      })
  )

  it.effect(
    "un literal retocado se detecta: el XML contra su fragmento y el PDF contra la ficha",
    () =>
      Effect.gen(function* () {
        const xml = yield* puerta(
          conManifiesto((m) => {
            const pasaje = m.pasajes["boe-a-2006-20764.a66.1"]!
            pasaje.literal = pasaje.literal.replace("9,5 10,50", "9,5 10,05")
          })
        )
        expect(hallazgos(xml)).toContain(
          "literal-distinto pasaje:boe-a-2006-20764.a66.1"
        )
        const pdf = yield* puerta(
          conManifiesto((m) => {
            const pasaje = m.pasajes["boe-a-2014-3123.c460"]!
            pasaje.literal = pasaje.literal.replace("460 461", "461 460")
          })
        )
        expect(hallazgos(pdf)).toEqual([`ficha-desactualizada paso:${PASO}`])
        expect(pdf.huellas[PASO]).not.toBe(
          (yield* puerta(artefactosSellados())).huellas[PASO]
        )
      })
  )

  it.effect(
    "el manifiesto rechaza claves repetidas, referencias rotas y huérfanos",
    () =>
      Effect.gen(function* () {
        const repetida = yield* puerta(
          conTextoDelManifiesto((m) =>
            m.replace('"escala": 4,', '"escala": 4, "escala": 2,')
          )
        )
        expect(hallazgos(repetida)).toEqual(["clave-duplicada manifiesto"])

        const otroPdf = `${PDF.slice(0, -1)}4`
        const rota = yield* puerta(
          conManifiesto((m) => {
            m.documentos[otroPdf] = m.documentos[PDF]
            delete m.documentos[PDF]
          })
        )
        expect(hallazgos(rota)).toContain(
          "referencia-rota pasaje:boe-a-2014-3123.c460"
        )
        expect(hallazgos(rota)).toContain(`huerfano documento:${otroPdf}`)

        const sobrante = artefactosSellados()
        sobrante.set("facsimiles/sin-declarar.png", new Uint8Array([1]))
        sobrante.set("fichas/otro.json", new Uint8Array([1]))
        expect(hallazgos(yield* puerta(sobrante))).toEqual([
          "fichero-huerfano fichero:facsimiles/sin-declarar.png",
          "fichero-huerfano fichero:fichas/otro.json",
        ])
      })
  )

  it.effect(
    "cada número de la operación sale de un literal del pasaje citado y la aritmética es exacta",
    () =>
      Effect.gen(function* () {
        const fuera = yield* puerta(
          conManifiesto((m) => {
            const tramo2 = paso(m).operacion[1]!
            tramo2.expresion = "(c458 - 6000) * 10.60%"
            tramo2.constantes[1] = {
              ...tramo2.constantes[1]!,
              valor: "10.60%",
              literal: "10,60",
            }
          })
        )
        expect(hallazgos(fuera)).toEqual([
          `constante-fuera-del-pasaje paso:${PASO}`,
        ])

        const inexacto = yield* puerta(
          conManifiesto((m) => {
            paso(m).operacion[1]!.resultado = "1186.61"
          })
        )
        expect(hallazgos(inexacto)).toEqual([`resultado-distinto paso:${PASO}`])

        const candidato = yield* puerta(
          conManifiesto((m) => {
            paso(m).cuantizacion.candidatos[1]!.importe = "1756.70"
          })
        )
        expect(hallazgos(candidato)).toEqual([`cuantizacion paso:${PASO}`])
      })
  )

  it.effect(
    "una cuantización documentada exige un pasaje con soporte «cuantizacion» cuyo literal fije el redondeo",
    () =>
      Effect.gen(function* () {
        const C458 = "boe-a-2014-3123.c458"
        // Promover el empate a «verificado» citando el pasaje que sólo define
        // la base imponible (casilla 458).
        const documentada = (
          fundamentos: ReadonlyArray<unknown>,
          soporte: boolean
        ) =>
          conManifiesto((m) => {
            paso(m).cuantizacion = {
              estado: "documentada",
              regla: "mitad-al-par",
              importe: "1756.60",
              fundamentos,
            } as unknown as PasoEditable["cuantizacion"]
            if (soporte) {
              paso(m).soportes.push({
                rol: "cuantizacion",
                pasaje: C458,
                nota: "Redondeo",
              })
            }
          })
        const base = "Base liquidable del ahorro sometida a gravamen"
        expect(
          hallazgos(
            yield* puerta(
              documentada([{ pasaje: C458, fragmento: base }], true),
              originales
            )
          )
        ).toEqual([`cuantizacion-sin-fundamento paso:${PASO}`])
        expect(
          hallazgos(
            yield* puerta(
              documentada(
                [{ pasaje: C458, fragmento: "redondeo al céntimo" }],
                true
              )
            )
          )
        ).toEqual([`fragmento-fuera-del-pasaje paso:${PASO}`])
        expect(
          hallazgos(
            yield* puerta(
              documentada([{ pasaje: C458, fragmento: base }], false)
            )
          )
        ).toEqual([
          `soporte-ausente paso:${PASO}`,
          `cuantizacion-sin-fundamento paso:${PASO}`,
        ])
        // La forma anterior (una lista de pasajes sin fragmento) ya no se lee.
        expect(
          hallazgos(
            yield* puerta(
              conManifiesto((m) => {
                paso(m).cuantizacion = {
                  estado: "documentada",
                  regla: "mitad-al-par",
                  importe: "1756.60",
                  pasajes: [C458],
                } as unknown as PasoEditable["cuantizacion"]
              })
            )
          )
        ).toEqual(["esquema manifiesto"])
      })
  )

  it.effect(
    "una entrada tomada de otro paso vale exactamente la salida que consume",
    () =>
      Effect.gen(function* () {
        const SIGUIENTE = "modelo-100.2013.casilla-463.ah-03"
        const conSiguiente = (valor: string, salida: string) =>
          conManifiesto((m) => {
            m.pasos[SIGUIENTE] = {
              entidad: "modelo-100/2013/casilla-463",
              titulo: "Casilla 463 · Cuota de la base liquidable del ahorro",
              supuesto: paso(m).supuesto,
              devengo: "2013-12-31",
              entradas: {
                c460: {
                  etiqueta: "Casilla 460",
                  valor,
                  unidad: "EUR",
                  origen: { tipo: "paso", paso: PASO, salida },
                },
              },
              operacion: [
                {
                  id: "c463",
                  descripcion: "463 = 460 (sin 462 en el supuesto)",
                  expresion: "c460",
                  resultado: valor,
                  constantes: [],
                },
              ],
              cuantizacion: {
                estado: "pendiente",
                motivo: "Sin regla de redondeo documentada",
                candidatos: [
                  { regla: "mitad-alejandose-de-cero", importe: "1756.61" },
                ],
              },
              soportes: [
                {
                  rol: "definicion",
                  pasaje: "boe-a-2014-3123.c463",
                  nota: "Define la casilla 463",
                },
              ],
            } as PasoEditable
          })
        // 1.756,61 es lo que espera AH-03, no lo que la casilla 460 produce.
        expect(
          hallazgos(yield* puerta(conSiguiente("1756.61", "exacto")))
        ).toEqual([`entrada-distinta paso:${SIGUIENTE}`])
        // Con el redondeo pendiente, la 460 no tiene importe cuantizado.
        expect(
          hallazgos(yield* puerta(conSiguiente("1756.61", "cuantizado")))
        ).toEqual([`salida-pendiente paso:${SIGUIENTE}`])
        // El exacto sí encadena: sólo falta sellar la ficha del paso nuevo.
        expect(
          hallazgos(yield* puerta(conSiguiente("1756.605", "exacto")))
        ).toEqual([`ficha-ausente paso:${SIGUIENTE}`])
      })
  )

  it.effect(
    "cada pasaje consolidado se cita vigente en el devengo del paso",
    () =>
      Effect.gen(function* () {
        const escala2015 = yield* puerta(
          conManifiesto((m) => {
            m.pasajes["boe-a-2006-20764.a66.1"]!.localizador.vigenteEn =
              "2015-12-31"
          })
        )
        expect(hallazgos(escala2015)).toEqual([
          `vigencia-ajena-al-devengo paso:${PASO}`,
        ])
        // Mover el devengo deja fuera los dos pasajes del artículo 66 (la
        // escala y la nota de vigencia), citados para el 31-12-2013.
        const devengo2015 = yield* puerta(
          conManifiesto((m) => {
            paso(m).devengo = "2015-12-31"
          })
        )
        expect(
          devengo2015.hallazgos.map((h) => [h.codigo, h.detalle.split(" ")[2]])
        ).toEqual([
          ["vigencia-ajena-al-devengo", "boe-a-2006-20764.a66.1"],
          ["vigencia-ajena-al-devengo", "boe-a-2006-20764.a66.nota2010"],
        ])
      })
  )

  it.effect(
    "la URL es de la sede de la autoridad declarada y nombra el identificador",
    () =>
      Effect.gen(function* () {
        const conDocumento = (cambio: Record<string, string>) =>
          conManifiesto((m) => {
            Object.assign(m.documentos[PDF]!, cambio)
          })
        const ruta = "/boe/dias/2014/03/24/pdfs/BOE-A-2014-3123.pdf"
        for (const cambio of [
          // Hosts que una tabla en un objeto plano hereda de Object.prototype.
          { url: `https://constructor${ruta}` },
          { url: `https://tostring${ruta}` },
          { url: `https://__proto__${ruta}` },
          // El PDF del BOE atribuido a la AEAT, con su URL o con la de la sede.
          { autoridad: "AEAT" },
          {
            autoridad: "AEAT",
            url: `https://sede.agenciatributaria.gob.es${ruta}`,
          },
          // Otra disposición del BOE en la URL.
          {
            url: "https://www.boe.es/boe/dias/2014/03/24/pdfs/BOE-A-2014-3124.pdf",
          },
        ]) {
          // Con la caché de originales poblada, si la hay, igual.
          expect(
            hallazgos(yield* puerta(conDocumento(cambio), originales)),
            Object.values(cambio).join(" ")
          ).toEqual(["esquema manifiesto"])
        }
      })
  )

  it.effect(
    "sin originales, la ficha sellada se coteja entera: estado, modo y herramientas incluidos",
    () =>
      Effect.gen(function* () {
        for (const [antes, despues] of [
          ['"resultado": "pendiente"', '"resultado": "verificado"'],
          ['"modo": "completo"', '"modo": "sellado"'],
          ['"version": "6.5.438"', '"version": "6.5.439"'],
          ['"verificacion": "verificado"', '"verificacion": "incompleto"'],
        ] as const) {
          const artefactos = artefactosSellados()
          const ficha = texto(artefactos.get(FICHA)!)
          expect(ficha).toContain(antes)
          artefactos.set(
            FICHA,
            new TextEncoder().encode(ficha.replace(antes, despues))
          )
          expect(hallazgos(yield* puerta(artefactos)), despues).toEqual([
            `ficha-desactualizada paso:${PASO}`,
          ])
        }
      })
  )

  it.effect("una ficha con BOM UTF-8 delante no es la sellada", () =>
    Effect.gen(function* () {
      const artefactos = artefactosSellados()
      const ficha = artefactos.get(FICHA)!
      const conBom = new Uint8Array(ficha.length + 3)
      conBom.set([0xef, 0xbb, 0xbf])
      conBom.set(ficha, 3)
      artefactos.set(FICHA, conBom)
      expect(hallazgos(yield* puerta(artefactos))).toEqual([
        `ficha-desactualizada paso:${PASO}`,
      ])
    })
  )

  it("un PROCEDENCIA_ALMACEN vacío, incompleto o corrupto es un error, no una prueba que se salta", () => {
    expect(originalesDelAlmacen([PDF, XML], {})).toBeNull()
    expect(
      originalesDelAlmacen([PDF, XML], { PROCEDENCIA_ALMACEN: undefined })
    ).toBeNull()
    for (const vacio of ["", "  "]) {
      expect(() =>
        originalesDelAlmacen([PDF, XML], { PROCEDENCIA_ALMACEN: vacio })
      ).toThrow("definida pero vacía")
    }
    const almacen = mkdtempSync(join(tmpdir(), "procedencia-almacen-"))
    try {
      expect(() =>
        originalesDelAlmacen([PDF, XML], { PROCEDENCIA_ALMACEN: almacen })
      ).toThrow(`no tiene el original ${PDF}`)
      mkdirSync(join(almacen, "sha256"))
      writeFileSync(join(almacen, "sha256", PDF), "no es el PDF")
      expect(() =>
        originalesDelAlmacen([PDF, XML], { PROCEDENCIA_ALMACEN: almacen })
      ).toThrow("tiene SHA-256")
    } finally {
      rmSync(almacen, { recursive: true, force: true })
    }
  })

  it.effect.skipIf(originales === null)(
    "con los originales: verificado salvo el redondeo, y un byte del original o un localizador movido fallan",
    () =>
      Effect.gen(function* () {
        const completo = yield* puerta(artefactosSellados(), originales)
        expect(hallazgos(completo)).toEqual([])
        expect(completo.modo).toBe("completo")
        expect(new Set(Object.values(completo.documentos))).toEqual(
          new Set(["verificado"])
        )
        expect(new Set(Object.values(completo.facsimiles))).toEqual(
          new Set(["verificado"])
        )
        expect(new Set(Object.values(completo.pasajes))).toEqual(
          new Set(["verificado"])
        )
        // El exacto 1.756,605 está documentado; el céntimo del empate, no.
        expect(completo.pasos[PASO]).toBe("pendiente")

        for (const sha of [PDF, XML]) {
          const alterados = new Map(originales!)
          alterados.set(sha, conByteCambiado(alterados.get(sha)!, 5000))
          expect(
            hallazgos(yield* puerta(artefactosSellados(), alterados))
          ).toContain(`huella-distinta documento:${sha}`)
        }

        // Bajar la caja de la casilla 460 una línea lee la 462: otro literal.
        const movida = yield* puerta(
          conManifiesto((m) => {
            m.pasajes["boe-a-2014-3123.c460"]!.localizador.caja = {
              x0: 82,
              y0: 310,
              x1: 450,
              y1: 318,
            }
          }),
          originales
        )
        expect(hallazgos(movida)).toContain(
          "literal-distinto pasaje:boe-a-2014-3123.c460"
        )
      }),
    30_000
  )
})
