// Las pruebas leen los artefactos sellados y el renderizador del disco, y el
// almacén de originales de PROCEDENCIA_ALMACEN cuando lo hay.
// @effect-diagnostics effect/nodeBuiltinImport:off
// @effect-diagnostics effect/processEnv:off
import { createHash } from "node:crypto"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { Effect, Layer, Option } from "effect"

import { rutaDelRenderizador } from "../../lib/procedencia/fuentes-disco"
import { FuentesDeVerificacion } from "../../lib/procedencia/verificador"

export const RAIZ_PROCEDENCIA = "lib/procedencia"

// Artefactos sellados de lib/procedencia como mapa ruta relativa → bytes.
export const artefactosSellados = (): Map<string, Uint8Array> => {
  const artefactos = new Map<string, Uint8Array>()
  artefactos.set(
    "manifiesto.json",
    readFileSync(join(RAIZ_PROCEDENCIA, "manifiesto.json"))
  )
  for (const directorio of ["facsimiles", "fichas"]) {
    for (const nombre of readdirSync(join(RAIZ_PROCEDENCIA, directorio))) {
      artefactos.set(
        `${directorio}/${nombre}`,
        readFileSync(join(RAIZ_PROCEDENCIA, directorio, nombre))
      )
    }
  }
  return artefactos
}

export const renderizador = () =>
  new Uint8Array(readFileSync(rutaDelRenderizador()))

// Almacén de originales para la verificación completa del corte real (en CI,
// tras «procedencia obtener»). `null` sólo si PROCEDENCIA_ALMACEN no está
// definida: un almacén declarado vacío, al que le falta un original o que lo
// tiene con otros bytes es un error, no una prueba que se salta.
export const originalesDelAlmacen = (
  shas: ReadonlyArray<string>,
  entorno: Readonly<Record<string, string | undefined>> = process.env
): Map<string, Uint8Array> | null => {
  const almacen = Object.hasOwn(entorno, "PROCEDENCIA_ALMACEN")
    ? entorno.PROCEDENCIA_ALMACEN
    : undefined
  if (almacen === undefined) return null
  if (almacen.trim() === "") {
    throw new Error(
      "PROCEDENCIA_ALMACEN está definida pero vacía: quítala o apúntala al almacén de «procedencia obtener»"
    )
  }
  const originales = new Map<string, Uint8Array>()
  for (const sha of shas) {
    const ruta = join(almacen, "sha256", sha)
    if (!existsSync(ruta)) {
      throw new Error(
        `PROCEDENCIA_ALMACEN=${almacen} no tiene el original ${sha}: obtenlo con «procedencia obtener»`
      )
    }
    const bytes = new Uint8Array(readFileSync(ruta))
    const huella = createHash("sha256").update(bytes).digest("hex")
    if (huella !== sha) {
      throw new Error(
        `PROCEDENCIA_ALMACEN=${almacen}: ${ruta} tiene SHA-256 ${huella}`
      )
    }
    originales.set(sha, bytes)
  }
  return originales
}

export const capaEnMemoria = (opciones: {
  readonly artefactos: ReadonlyMap<string, Uint8Array>
  readonly originales: ReadonlyMap<string, Uint8Array> | null
  readonly renderizador: Uint8Array
}) =>
  Layer.succeed(FuentesDeVerificacion, {
    hayAlmacen: opciones.originales !== null,
    leerArtefacto: (ruta: string) =>
      Effect.succeed(Option.fromUndefinedOr(opciones.artefactos.get(ruta))),
    listarDirectorio: (ruta: string) =>
      Effect.succeed(
        [...opciones.artefactos.keys()]
          .filter((clave) => clave.startsWith(`${ruta}/`))
          .map((clave) => clave.slice(ruta.length + 1))
          .sort()
      ),
    leerOriginal: (sha: string) =>
      Effect.succeed(Option.fromUndefinedOr(opciones.originales?.get(sha))),
    leerRenderizador: Effect.succeed(opciones.renderizador),
  })

export const conByteCambiado = (bytes: Uint8Array, posicion: number) => {
  const copia = new Uint8Array(bytes)
  copia[posicion] = copia[posicion]! ^ 0x01
  return copia
}

// PDF mínimo de una página de 200 × 100 pt con una línea en Helvetica (fuente
// estándar, sin incrustar) y la tabla de referencias cruzadas exacta.
export const pdfSintetico = (texto: string): Uint8Array => {
  const contenido = `BT /F1 10 Tf 20 60 Td (${texto}) Tj ET`
  const objetos = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`,
  ]
  let pdf = "%PDF-1.4\n"
  const desplazamientos: Array<number> = []
  objetos.forEach((objeto, i) => {
    desplazamientos.push(pdf.length)
    pdf += `${i + 1} 0 obj\n${objeto}\nendobj\n`
  })
  const xref = pdf.length
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`
  for (const d of desplazamientos)
    pdf += `${String(d).padStart(10, "0")} 00000 n \n`
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return new TextEncoder().encode(pdf)
}
