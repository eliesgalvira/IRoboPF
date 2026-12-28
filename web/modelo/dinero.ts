/**
 * Importes de la hoja: céntimos exactos en `bigint` de punta a punta. Ninguna
 * cifra que se pinta pasa por `number`: se formatea desde los céntimos del
 * motor y las diferencias se restan en `bigint`.
 */
import Decimal from "decimal.js"

/** Signo menos tipográfico (U+2212), el que se lee en una tabla de cifras. */
export const MENOS = "−"
/** Espacio fino no separable entre la cifra y su unidad. */
const ESPACIO_UNIDAD = " "

const agruparMiles = (entero: string): string =>
  entero.replace(/\B(?=(\d{3})+(?!\d))/g, ".")

const absoluto = (valor: bigint): bigint => (valor < 0n ? -valor : valor)

/**
 * «28.000,00»: miles con punto y dos decimales con coma, desde céntimos.
 * Un negativo lleva el signo menos tipográfico. Con `signo: "siempre"`, un
 * positivo lleva «+» (columna de diferencias); el cero no lleva signo.
 */
export const formatearEuros = (
  centimos: bigint,
  opciones?: { readonly signo?: "negativo" | "siempre" }
): string => {
  const abs = absoluto(centimos)
  const texto = `${agruparMiles((abs / 100n).toString())},${(abs % 100n).toString().padStart(2, "0")}`
  if (centimos < 0n) return `${MENOS}${texto}`
  if (centimos > 0n && opciones?.signo === "siempre") return `+${texto}`
  return texto
}

/** «28.000» sin decimales, para rótulos de tramos y del caso; trunca hacia cero. */
export const formatearEurosEnteros = (centimos: bigint): string => {
  const texto = agruparMiles((absoluto(centimos) / 100n).toString())
  return centimos < 0n ? `${MENOS}${texto}` : texto
}

/** Cifra con su unidad: «4.079,71 €». */
export const conEuro = (texto: string): string => `${texto}${ESPACIO_UNIDAD}€`

/**
 * Céntimos exactos de un importe decimal ya cuantizado al céntimo por el
 * motor. Un importe con más de dos decimales se trunca: el redondeo es del
 * motor, nunca de la interfaz.
 */
export const centimosDeDecimal = (valor: Decimal): bigint => {
  const texto = valor.toFixed(2, Decimal.ROUND_DOWN)
  const negativo = texto.startsWith("-")
  const [enteros = "0", decimales = "00"] = (
    negativo ? texto.slice(1) : texto
  ).split(".")
  const magnitud = BigInt(enteros) * 100n + BigInt(decimales)
  return negativo ? -magnitud : magnitud
}

/** Euros exactos (Decimal) de unos céntimos, para devolverlos al motor. */
export const decimalDeCentimos = (centimos: bigint): Decimal =>
  new Decimal(centimos.toString()).div(100)

/**
 * Lee un importe tecleado en formato español («28.000,5», «28000», «1.814,40»)
 * y devuelve sus céntimos. El punto sólo separa miles si agrupa de tres en
 * tres: «1814.40», el punto decimal de un teclado numérico, son 1.814,40 € y
 * no 181.440 €. `null` si no es un importe o tiene más de dos decimales.
 */
export const leerImporte = (texto: string): bigint | null => {
  const limpio = texto.replace(/\s|€/g, "")
  const encaje =
    /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(limpio) ??
    /^(\d+)\.(\d{1,2})$/.exec(limpio)
  if (encaje === null) return null
  const [, enteros = "0", decimales = ""] = encaje
  return (
    BigInt(enteros.replace(/\./g, "")) * 100n + BigInt(decimales.padEnd(2, "0"))
  )
}

/** Texto editable de un importe: sin miles, con coma decimal («28000,00»). */
export const textoEditable = (centimos: bigint): string =>
  `${(centimos / 100n).toString()},${(absoluto(centimos) % 100n).toString().padStart(2, "0")}`

/** «14,57 %» con dos decimales y coma, desde un Decimal ya en por ciento. */
export const formatearPorcentaje = (porCiento: Decimal): string => {
  const texto = porCiento
    .toFixed(2, Decimal.ROUND_HALF_UP)
    .replace("-", MENOS)
    .replace(".", ",")
  return `${texto}${ESPACIO_UNIDAD}%`
}

/** Tipo de una escala («9,5 %», «12 %»): sin ceros de relleno. */
export const formatearTipo = (porCiento: Decimal.Value): string =>
  `${new Decimal(porCiento).toString().replace(".", ",")}${ESPACIO_UNIDAD}%`

/**
 * Importe exacto antes de redondear, con todos sus decimales (al menos dos):
 * «4.079,7134». Sin redondeo: es la cifra que el motor redondea después.
 */
export const formatearExacto = (valor: Decimal.Value): string => {
  const d = new Decimal(valor)
  const [enteros = "0", decimales = ""] = d.abs().toFixed().split(".")
  const texto = `${agruparMiles(enteros)},${decimales.padEnd(2, "0")}`
  return d.isNegative() && !d.isZero() ? `${MENOS}${texto}` : texto
}
