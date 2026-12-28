import { PDFiumModule } from "@hyzyla/pdfium"
import { Effect, Schema } from "effect"

import type { Caja } from "./contrato"
import { codificarPng } from "./png"

export class RenderizadoFallido extends Schema.TaggedErrorClass<RenderizadoFallido>()(
  "RenderizadoFallido",
  { motivo: Schema.String, causa: Schema.Defect }
) {}

type ModuloPdfium = Awaited<ReturnType<typeof PDFiumModule>>

// Bitmap BGRA de PDFium; con FPDF_REVERSE_BYTE_ORDER queda en orden RGBA.
const FORMATO_BGRA = 4
const FPDF_REVERSE_BYTE_ORDER = 0x10

export interface Recorte {
  readonly png: Uint8Array
  readonly ancho: number
  readonly alto: number
}

// Sesión síncrona de PDFium: abre, pinta y libera todo lo reservado, también
// si algo falla a medias.
const pintar = (
  modulo: ModuloPdfium,
  pdf: Uint8Array,
  pagina: number,
  encuadre: Caja,
  escala: number
): Recorte => {
  modulo._FPDF_InitLibraryWithConfig({
    version: 2,
    m_pIsolate: null,
    m_pUserFontPaths: null,
    m_v8EmbedderSlot: 0,
    m_pPlatform: null,
  })
  const reservas: Array<number> = []
  const reservar = (bytes: number) => {
    const puntero = modulo.wasmExports.malloc(bytes)
    if (puntero === 0) {
      throw new RangeError(`PDFium no pudo reservar ${bytes} bytes`)
    }
    reservas.push(puntero)
    return puntero
  }
  let documento = 0
  let hoja = 0
  let mapa = 0
  try {
    const datos = reservar(pdf.length)
    modulo.HEAPU8.set(pdf, datos)
    documento = modulo._FPDF_LoadMemDocument(datos, pdf.length, 0)
    if (documento === 0) {
      throw new Error(
        `PDFium no abre el documento (error ${modulo._FPDF_GetLastError()})`
      )
    }
    hoja = modulo._FPDF_LoadPage(documento, pagina - 1)
    if (hoja === 0) {
      throw new Error(`PDFium no abre la página ${pagina}`)
    }
    const ancho = (encuadre.x1 - encuadre.x0) * escala
    const alto = (encuadre.y1 - encuadre.y0) * escala
    const pixeles = reservar(ancho * alto * 4)
    mapa = modulo._FPDFBitmap_CreateEx(
      ancho,
      alto,
      FORMATO_BGRA,
      pixeles,
      ancho * 4
    )
    modulo._FPDFBitmap_FillRect(mapa, 0, 0, ancho, alto, 0xffffffff)
    modulo._FPDF_RenderPageBitmap(
      mapa,
      hoja,
      -encuadre.x0 * escala,
      -encuadre.y0 * escala,
      Math.round(modulo._FPDF_GetPageWidth(hoja) * escala),
      Math.round(modulo._FPDF_GetPageHeight(hoja) * escala),
      0,
      FPDF_REVERSE_BYTE_ORDER
    )
    const rgba = modulo.HEAPU8.slice(pixeles, pixeles + ancho * alto * 4)
    return { png: codificarPng(rgba, ancho, alto), ancho, alto }
  } finally {
    if (mapa !== 0) modulo._FPDFBitmap_Destroy(mapa)
    if (hoja !== 0) modulo._FPDF_ClosePage(hoja)
    if (documento !== 0) modulo._FPDF_CloseDocument(documento)
    for (const puntero of reservas) modulo.wasmExports.free(puntero)
    modulo._FPDF_DestroyLibrary()
  }
}

// Recorte de una página con PDFium compilado a WebAssembly. Se pinta sólo el
// contenido de la página (sin anotaciones ni texto LCD, que tiñe los bordes de
// las letras) sobre blanco opaco, desplazando la página para que el encuadre
// caiga en el origen del mapa de bits: con una escala entera los bordes del
// encuadre coinciden con bordes de píxel. WebAssembly no tiene variantes por
// CPU, así que el resultado no depende de la máquina que lo pinta.
export const renderizarRecorte = Effect.fn("procedencia.renderizarRecorte")(
  function* (
    wasm: Uint8Array,
    pdf: Uint8Array,
    pagina: number,
    encuadre: Caja,
    escala: number
  ) {
    const modulo = yield* Effect.tryPromise({
      try: () =>
        PDFiumModule({ wasmBinary: wasm.slice().buffer, locateFile: () => "" }),
      catch: (causa) =>
        new RenderizadoFallido({ motivo: "no se pudo iniciar PDFium", causa }),
    })
    return yield* Effect.try({
      try: () => pintar(modulo, pdf, pagina, encuadre, escala),
      catch: (causa) =>
        new RenderizadoFallido({
          motivo: causa instanceof Error ? causa.message : "PDFium falló",
          causa,
        }),
    })
  }
)
