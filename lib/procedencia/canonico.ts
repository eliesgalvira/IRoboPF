import type { Effect } from "effect"

import { sha256Texto, type Sha256 } from "./sha256"

// Serialización canónica JCS (RFC 8785) para el subconjunto I-JSON que usa la
// procedencia: claves ordenadas por unidades UTF-16, sin espacios y con la
// serialización de cadenas y números de ECMAScript, que es la que fija la RFC.
// Dos valores con el mismo contenido producen los mismos bytes, sea cual sea el
// orden en que se escribieron sus propiedades.
export type ValorJson =
  | null
  | boolean
  | number
  | string
  | ReadonlyArray<ValorJson>
  | { readonly [clave: string]: ValorJson }

export const canonico = (valor: ValorJson): string => {
  if (valor === null || typeof valor !== "object") {
    if (typeof valor === "number" && !Number.isFinite(valor)) {
      throw new RangeError("JCS no admite números no finitos")
    }
    return JSON.stringify(valor)
  }
  if (Array.isArray(valor)) {
    return `[${valor.map(canonico).join(",")}]`
  }
  const objeto = valor as { readonly [clave: string]: ValorJson }
  const claves = Object.keys(objeto).sort()
  return `{${claves
    .map((clave) => `${JSON.stringify(clave)}:${canonico(objeto[clave])}`)
    .join(",")}}`
}

export const huellaCanonica = (valor: ValorJson): Effect.Effect<Sha256> =>
  sha256Texto(canonico(valor))
