import { zlibSync } from "fflate"

// Codificador PNG mínimo y determinista (png-rgb8-filtro0-zlib9): RGB de 8 bits,
// filtro 0 en cada fila, una sola IDAT comprimida con zlib nivel 9 de fflate y
// sin fragmentos auxiliares (ni fecha, ni gamma, ni texto). Los mismos píxeles
// dan siempre los mismos bytes, que es lo que permite sellar un facsímil por su
// huella y volver a derivarlo.

const TABLA_CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) {
    c = (c & 1) === 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  }
  return c >>> 0
})

const crc32 = (bytes: Uint8Array) => {
  let c = 0xffffffff
  for (const octeto of bytes) {
    c = TABLA_CRC[(c ^ octeto) & 0xff]! ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

const fragmento = (tipo: string, datos: Uint8Array) => {
  const salida = new Uint8Array(12 + datos.length)
  const vista = new DataView(salida.buffer)
  vista.setUint32(0, datos.length)
  salida.set(new TextEncoder().encode(tipo), 4)
  salida.set(datos, 8)
  vista.setUint32(8 + datos.length, crc32(salida.subarray(4, 8 + datos.length)))
  return salida
}

const FIRMA = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)

// `rgba`: ancho × alto píxeles de 4 octetos; el canal alfa se descarta (el
// facsímil se pinta sobre fondo blanco opaco).
export const codificarPng = (
  rgba: Uint8Array,
  ancho: number,
  alto: number
): Uint8Array => {
  if (rgba.length !== ancho * alto * 4) {
    throw new RangeError("el mapa de bits no mide ancho × alto × 4")
  }
  const fila = 1 + ancho * 3
  const crudo = new Uint8Array(alto * fila)
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) {
      const origen = (y * ancho + x) * 4
      const destino = y * fila + 1 + x * 3
      crudo[destino] = rgba[origen]!
      crudo[destino + 1] = rgba[origen + 1]!
      crudo[destino + 2] = rgba[origen + 2]!
    }
  }
  const cabecera = new Uint8Array(13)
  const vista = new DataView(cabecera.buffer)
  vista.setUint32(0, ancho)
  vista.setUint32(4, alto)
  cabecera.set([8, 2, 0, 0, 0], 8) // 8 bits, RGB, deflate, filtro adaptativo, sin entrelazado
  const partes = [
    FIRMA,
    fragmento("IHDR", cabecera),
    fragmento("IDAT", zlibSync(crudo, { level: 9 })),
    fragmento("IEND", new Uint8Array(0)),
  ]
  const salida = new Uint8Array(
    partes.reduce((total, p) => total + p.length, 0)
  )
  let posicion = 0
  for (const parte of partes) {
    salida.set(parte, posicion)
    posicion += parte.length
  }
  return salida
}
