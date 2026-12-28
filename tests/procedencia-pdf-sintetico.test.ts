// Cada prueba da sus propias fuentes de verificación.
// @effect-diagnostics effect/strictEffectProvide:off
import { describe, expect, it } from "@effect/vitest"
import { Effect, Result } from "effect"

import { renderizarRecorte } from "../lib/procedencia/facsimil-pdf"
import { serializarFicha } from "../lib/procedencia/ficha"
import { leerCaja, leerPaginaPdf } from "../lib/procedencia/lectura-pdf"
import { ejecutarPuerta, generarFichas } from "../lib/procedencia/puerta"
import { sha256 } from "../lib/procedencia/sha256"
import { verificar } from "../lib/procedencia/verificador"
import {
  capaEnMemoria,
  conByteCambiado,
  pdfSintetico,
  renderizador,
} from "./helpers/procedencia"

// Un documento sintético recorre de verdad pdf.js y PDFium (WebAssembly) en
// CI, sin red ni originales: sellado, verificación completa y manipulaciones.
const wasm = renderizador()
const LITERAL = "Casilla 460 = 570 + 1186,605"
const CAJA = { x0: 10, y0: 28, x1: 190, y1: 44 }
const ENCUADRE = { x0: 0, y0: 20, x1: 200, y1: 50 }

const manifiesto = (
  sha: string,
  bytes: number,
  png: { sha256: string; bytes: number },
  literal = LITERAL
) =>
  JSON.stringify({
    version: 1,
    herramientas: {
      lecturaPdf: {
        paquete: "pdfjs-dist",
        version: "6.5.438",
        algoritmo: "lectura-pdf-v1",
      },
      renderizadoPdf: {
        paquete: "@hyzyla/pdfium",
        version: "2.1.13",
        wasmSha256:
          "71aec412a303a0405baee21c3d6d3f30ad2033dc02444130fe476be3976e2d09",
        codificacion: "png-rgb8-filtro0-zlib9",
      },
      lecturaXml: { algoritmo: "lectura-xml-v1" },
    },
    documentos: {
      [sha]: {
        formato: "pdf",
        bytes,
        autoridad: "BOE",
        edicion: "publicacion-oficial",
        idOficial: "BOE-A-2099-1",
        titulo: "Documento sintético de prueba",
        url: "https://www.boe.es/boe/dias/2099/01/01/pdfs/BOE-A-2099-1.pdf",
        fechaPublicacion: "2099-01-01",
        vigencia: { desde: "2099-01-02", hasta: null },
        capturadoEl: "2099-01-01",
      },
    },
    facsimiles: {
      "sintetico.p1": {
        tipo: "recorte-pdf",
        documento: sha,
        pagina: 1,
        encuadre: ENCUADRE,
        escala: 2,
        ...png,
      },
    },
    pasajes: {
      "sintetico.c460": {
        documento: sha,
        facsimil: "sintetico.p1",
        localizador: {
          tipo: "pdf",
          pagina: 1,
          paginaImpresa: "1",
          referencia: "Línea única",
          caja: CAJA,
        },
        literal,
      },
    },
    pasos: {
      "sintetico.c460": {
        entidad: "sintetico/2099/casilla-460",
        titulo: "Casilla 460 sintética",
        supuesto: { id: "S-1", descripcion: "Prueba" },
        devengo: "2099-12-31",
        entradas: {},
        operacion: [
          {
            id: "cuota",
            descripcion: "Suma impresa",
            expresion: "570 + 1186.605",
            resultado: "1756.605",
            constantes: [
              { valor: "570", pasaje: "sintetico.c460", literal: "570" },
              {
                valor: "1186.605",
                pasaje: "sintetico.c460",
                literal: "1186,605",
              },
            ],
          },
        ],
        cuantizacion: {
          estado: "pendiente",
          motivo: "Empate de medio céntimo sin regla documentada",
          candidatos: [
            { regla: "mitad-alejandose-de-cero", importe: "1756.61" },
            { regla: "mitad-al-par", importe: "1756.60" },
          ],
        },
        soportes: [
          {
            rol: "definicion",
            pasaje: "sintetico.c460",
            nota: "Define la casilla",
          },
        ],
      },
    },
  })

// Sella el documento: pinta el facsímil, escribe el manifiesto y genera la
// ficha con una verificación completa, como haría «procedencia sellar».
const sellar = Effect.fn(function* (pdf: Uint8Array) {
  const sha = yield* sha256(pdf)
  const { png } = yield* renderizarRecorte(wasm, pdf, 1, ENCUADRE, 2)
  const huellaPng = yield* sha256(png)
  const artefactos = new Map<string, Uint8Array>([
    [
      "manifiesto.json",
      new TextEncoder().encode(
        manifiesto(sha, pdf.length, { sha256: huellaPng, bytes: png.length })
      ),
    ],
    [`facsimiles/${huellaPng}.png`, png],
  ])
  const originales = new Map([[sha, pdf]])
  const capa = capaEnMemoria({ artefactos, originales, renderizador: wasm })
  const informe = yield* verificar().pipe(Effect.provide(capa))
  const ficha = Result.getOrThrow(generarFichas(informe)).get("sintetico.c460")!
  artefactos.set(
    "fichas/sintetico.c460.json",
    new TextEncoder().encode(serializarFicha(ficha))
  )
  return { sha, png, huellaPng, artefactos, originales }
})

const puerta = (
  artefactos: ReadonlyMap<string, Uint8Array>,
  originales: ReadonlyMap<string, Uint8Array>
) =>
  ejecutarPuerta().pipe(
    Effect.provide(
      capaEnMemoria({ artefactos, originales, renderizador: wasm })
    )
  )

const codigos = (informe: {
  readonly hallazgos: ReadonlyArray<{ codigo: string }>
}) => informe.hallazgos.map((h) => h.codigo)

describe("procedencia sobre un PDF sintético", () => {
  it.effect("pdf.js lee la caja y PDFium pinta el mismo PNG cada vez", () =>
    Effect.gen(function* () {
      const pdf = pdfSintetico(LITERAL)
      const pagina = yield* leerPaginaPdf(pdf, 1)
      expect(leerCaja(pagina.elementos, CAJA)).toEqual({
        literal: LITERAL,
        girados: 0,
      })
      expect(
        leerCaja(pagina.elementos, { ...CAJA, y0: 45, y1: 60 }).literal
      ).toBe("")
      const primero = yield* renderizarRecorte(wasm, pdf, 1, ENCUADRE, 2)
      const segundo = yield* renderizarRecorte(wasm, pdf, 1, ENCUADRE, 2)
      expect(primero.ancho).toBe(400)
      expect(primero.alto).toBe(60)
      expect(yield* sha256(segundo.png)).toBe(yield* sha256(primero.png))
    })
  )

  it.effect(
    "sellado y verificado con el original; un byte del original lo invalida",
    () =>
      Effect.gen(function* () {
        const { sha, artefactos, originales } = yield* sellar(
          pdfSintetico(LITERAL)
        )
        const informe = yield* puerta(artefactos, originales)
        expect(codigos(informe)).toEqual([])
        expect(informe.pasajes["sintetico.c460"]).toBe("verificado")
        expect(informe.pasos["sintetico.c460"]).toBe("pendiente")

        const alterado = new Map([
          [sha, conByteCambiado(originales.get(sha)!, 200)],
        ])
        expect(codigos(yield* puerta(artefactos, alterado))).toEqual([
          "huella-distinta",
        ])
      })
  )

  it.effect(
    "un facsímil sustituido no se puede volver a derivar aunque el manifiesto recoja su huella",
    () =>
      Effect.gen(function* () {
        const { sha, png, huellaPng, artefactos, originales } = yield* sellar(
          pdfSintetico(LITERAL)
        )
        // Otro documento con otro texto, pintado con la misma receta.
        const falso = (yield* renderizarRecorte(
          wasm,
          pdfSintetico("Casilla 460 = 0"),
          1,
          ENCUADRE,
          2
        )).png
        const huellaFalsa = yield* sha256(falso)
        const manipulados = new Map(artefactos)
        manipulados.delete(`facsimiles/${huellaPng}.png`)
        manipulados.set(`facsimiles/${huellaFalsa}.png`, falso)
        const texto = new TextDecoder().decode(
          artefactos.get("manifiesto.json")!
        )
        manipulados.set(
          "manifiesto.json",
          new TextEncoder().encode(
            texto
              .replace(huellaPng, huellaFalsa)
              .replace(`"bytes":${png.length}`, `"bytes":${falso.length}`)
          )
        )
        expect(codigos(yield* puerta(manipulados, originales))).toEqual([
          "facsimil-no-reproducible",
        ])
        expect(sha).toMatch(/^[0-9a-f]{64}$/)
      })
  )

  it.effect("un literal que el original no dice se rechaza", () =>
    Effect.gen(function* () {
      const { sha, png, huellaPng, artefactos, originales } = yield* sellar(
        pdfSintetico(LITERAL)
      )
      const manipulados = new Map(artefactos)
      manipulados.set(
        "manifiesto.json",
        new TextEncoder().encode(
          manifiesto(
            sha,
            originales.get(sha)!.length,
            { sha256: huellaPng, bytes: png.length },
            "Casilla 461 = 570 + 1186,605"
          )
        )
      )
      expect(codigos(yield* puerta(manipulados, originales))).toEqual([
        "literal-distinto",
      ])
    })
  )
})
