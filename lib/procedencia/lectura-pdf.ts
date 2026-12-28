import { Effect, Schema } from "effect"
import type { TextItem } from "pdfjs-dist/types/src/display/api"

import type { Caja } from "./contrato"

export class PdfIlegible extends Schema.TaggedErrorClass<PdfIlegible>()(
  "PdfIlegible",
  { motivo: Schema.String, causa: Schema.Defect }
) {}

// Un fragmento de texto de pdf.js en el sistema de la caja: x a la izquierda,
// y en la línea base, ancho y alto en puntos.
export interface ElementoTexto {
  readonly texto: string
  readonly x: number
  readonly y: number
  readonly ancho: number
  readonly alto: number
  readonly girado: boolean
}

export interface PaginaLeida {
  readonly ancho: number
  readonly alto: number
  // Rotación de la página y origen de la CropBox: la geometría de los
  // localizadores sólo está definida con rotación 0 y origen (0, 0).
  readonly rotacion: number
  readonly origen: readonly [number, number]
  readonly elementos: ReadonlyArray<ElementoTexto>
}

// lectura-pdf-v1: el texto de una caja, de forma determinista y sin
// interpretar el contenido.
//   1. Entran los fragmentos no vacíos cuyo rectángulo [x, y − alto, x + ancho, y]
//      cabe entero en la caja. Un fragmento girado dentro de la caja es un error.
//   2. Se ordenan por línea base y por x; una línea agrupa los fragmentos cuya
//      base dista 1 pt o menos de la del primero.
//   3. Dentro de una línea se concatenan por x, con un espacio cuando el hueco
//      supera 1 pt y no hay ya un blanco en la unión.
//   4. Cada línea colapsa sus blancos en un espacio y se recorta; las líneas
//      no vacías se unen con «\n».
const TOLERANCIA_PT = 1

export const leerCaja = (
  elementos: ReadonlyArray<ElementoTexto>,
  caja: Caja
): { readonly literal: string; readonly girados: number } => {
  const dentro = elementos.filter(
    (e) =>
      e.texto !== "" &&
      caja.x0 <= e.x &&
      e.x + e.ancho <= caja.x1 &&
      caja.y0 <= e.y - e.alto &&
      e.y <= caja.y1
  )
  const ordenados = dentro
    .map((elemento, indice) => ({ elemento, indice }))
    .sort(
      (a, b) =>
        a.elemento.y - b.elemento.y ||
        a.elemento.x - b.elemento.x ||
        a.indice - b.indice
    )
    .map(({ elemento }) => elemento)
  const lineas: Array<Array<ElementoTexto>> = []
  for (const elemento of ordenados) {
    const actual = lineas.at(-1)
    if (actual !== undefined && elemento.y - actual[0]!.y <= TOLERANCIA_PT) {
      actual.push(elemento)
    } else {
      lineas.push([elemento])
    }
  }
  const literal = lineas
    .map((linea) => {
      const porX = [...linea].sort((a, b) => a.x - b.x)
      let texto = ""
      let finAnterior: number | null = null
      for (const elemento of porX) {
        if (
          finAnterior !== null &&
          elemento.x - finAnterior > TOLERANCIA_PT &&
          !/\s$/.test(texto) &&
          !/^\s/.test(elemento.texto)
        ) {
          texto += " "
        }
        texto += elemento.texto
        finAnterior = elemento.x + elemento.ancho
      }
      return texto.replace(/\s+/g, " ").trim()
    })
    .filter((linea) => linea !== "")
    .join("\n")
  return { literal, girados: dentro.filter((e) => e.girado).length }
}

type Pdfjs = typeof import("pdfjs-dist/legacy/build/pdf.mjs")

const cargarPdfjs = Effect.tryPromise({
  try: (): Promise<Pdfjs> => import("pdfjs-dist/legacy/build/pdf.mjs"),
  catch: (causa) =>
    new PdfIlegible({ motivo: "no se pudo cargar pdf.js", causa }),
})

// Versión de pdf.js que lee: el manifiesto la fija y el verificador la exige.
export const versionPdfjs = cargarPdfjs.pipe(
  Effect.map((pdfjs) => pdfjs.version)
)

const directorioPdfjs = (subdirectorio: string) =>
  decodeURIComponent(
    new URL(`${subdirectorio}/`, import.meta.resolve("pdfjs-dist/package.json"))
      .pathname
  )

export const leerPaginaPdf = Effect.fn("procedencia.leerPaginaPdf")(function* (
  bytes: Uint8Array,
  pagina: number
) {
  const pdfjs = yield* cargarPdfjs
  const carga = yield* Effect.acquireRelease(
    Effect.try({
      try: () =>
        pdfjs.getDocument({
          // pdf.js se queda con el búfer y no admite un Buffer de Node: se le
          // da una copia en un Uint8Array propio.
          data: new Uint8Array(bytes),
          useSystemFonts: false,
          disableFontFace: true,
          verbosity: 0,
          standardFontDataUrl: directorioPdfjs("standard_fonts"),
          cMapUrl: directorioPdfjs("cmaps"),
          cMapPacked: true,
        }),
      catch: (causa) =>
        new PdfIlegible({ motivo: "pdf.js rechaza el documento", causa }),
    }),
    (carga) => Effect.promise(() => carga.destroy())
  )
  const documento = yield* Effect.tryPromise({
    try: () => carga.promise,
    catch: (causa) => new PdfIlegible({ motivo: "PDF ilegible", causa }),
  })
  if (pagina > documento.numPages) {
    return yield* new PdfIlegible({
      motivo: `la página ${pagina} no existe (el PDF tiene ${documento.numPages})`,
      causa: null,
    })
  }
  const hoja = yield* Effect.tryPromise({
    try: () => documento.getPage(pagina),
    catch: (causa) => new PdfIlegible({ motivo: `página ${pagina}`, causa }),
  })
  const contenido = yield* Effect.tryPromise({
    try: () => hoja.getTextContent(),
    catch: (causa) =>
      new PdfIlegible({ motivo: `texto de la página ${pagina}`, causa }),
  })
  const viewport = hoja.getViewport({ scale: 1 })
  const elementos = contenido.items
    .filter((item): item is TextItem => "str" in item)
    .map((item): ElementoTexto => {
      const [, b, c, , e, f] = item.transform as [
        number,
        number,
        number,
        number,
        number,
        number,
      ]
      const [x, y] = viewport.convertToViewportPoint(e, f) as [number, number]
      return {
        texto: item.str,
        x,
        y,
        ancho: item.width,
        alto: item.height,
        girado: b !== 0 || c !== 0,
      }
    })
  const [x0, y0, x1, y1] = hoja.view as [number, number, number, number]
  return {
    ancho: x1 - x0,
    alto: y1 - y0,
    rotacion: hoja.rotate,
    origen: [x0, y0],
    elementos,
  } satisfies PaginaLeida
}, Effect.scoped)
