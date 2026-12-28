/**
 * Sella el Excel histórico: `bun scripts/huellas-excel-legacy.ts <ruta.xlsx>` escribe en
 * `tests/oraculo-legacy/huellas.json` el SHA-256 del libro y, por hoja, el de sus celdas. Con ese
 * fichero, las pruebas pesadas comprueban la transcripción del oráculo sin el libro (152 MB, fuera
 * del repositorio). Solo hace falta repetirlo para verificar el sello contra el original.
 */
// @effect-diagnostics effect/nodeBuiltinImport:off
// @effect-diagnostics effect/globalConsole:off
import { createHash } from "node:crypto"
import { createReadStream, writeFileSync } from "node:fs"

import { Unzip, UnzipInflate } from "fflate"

import {
  hojasLegacy,
  type CeldaLegacy,
} from "../tests/oraculo-legacy/calculo-salario-irpf"
import { selladorDeHoja } from "../tests/oraculo-legacy/sellar-hoja"

const [ruta] = process.argv.slice(2)
if (ruta === undefined) {
  throw new Error("Uso: bun scripts/huellas-excel-legacy.ts <ruta.xlsx>")
}

const CELDA = /<c ([^>]*)>(?:<v>(.*?)<\/v>|<is><t[^>]*>(.*?)<\/t><\/is>)<\/c>/g

const celdasDe = (fila: string): ReadonlyArray<CeldaLegacy> =>
  Array.from(fila.matchAll(CELDA), ([, atributos, numero, texto]) =>
    atributos!.includes('t="inlineStr"')
      ? (texto ?? "").replaceAll("&amp;", "&")
      : Number(numero)
  )

const nombres = new Map(
  hojasLegacy().map(({ nombre }, i) => [
    `xl/worksheets/sheet${i + 1}.xml`,
    nombre,
  ])
)
const hojas: Record<string, { filas: number; sha256: string }> = {}
const libro = createHash("sha256")
const zip = new Unzip()
zip.register(UnzipInflate)
zip.onfile = (fichero) => {
  const nombre = nombres.get(fichero.name)
  if (nombre === undefined) return
  const sello = selladorDeHoja()
  const texto = new TextDecoder()
  let pendiente = ""
  fichero.ondata = (error, trozo, ultimo) => {
    if (error !== null) throw error
    const filas = (pendiente + texto.decode(trozo, { stream: !ultimo })).split(
      "</row>"
    )
    pendiente = filas.pop()!
    for (const fila of filas) sello.fila(celdasDe(fila))
    if (ultimo) hojas[nombre] = sello.cerrar()
  }
  fichero.start()
}
for await (const trozo of createReadStream(ruta)) {
  const bytes = trozo as Uint8Array
  libro.update(bytes)
  zip.push(bytes)
}
zip.push(new Uint8Array(), true)

const sinSellar = [...nombres.values()].filter((nombre) => !(nombre in hojas))
if (sinSellar.length > 0) {
  throw new Error(`El libro no trae estas hojas: ${sinSellar.join(", ")}`)
}

const sellado = { libro: { sha256: libro.digest("hex") }, hojas }
writeFileSync(
  new URL("../tests/oraculo-legacy/huellas.json", import.meta.url),
  `${JSON.stringify(sellado, null, 2)}\n`
)
console.log(`${Object.keys(hojas).length} hojas selladas`)
