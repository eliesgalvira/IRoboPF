/**
 * El papel del BOE: el fragmento XML sellado pintado como texto legal, con
 * el pasaje resaltado por sus bytes exactos y las cifras que el manifiesto
 * ata a pasos del cálculo marcadas con la misma regla con la que el
 * manifiesto comprueba que están (`aparicionesLiteralNumerico`).
 *
 * No hay `innerHTML`: el XML se lee con `DOMParser` y se reconstruye con una
 * lista cerrada de elementos, sin atributos más allá de su clase.
 */
import { aparicionesLiteralNumerico } from "@/lib/procedencia/aritmetica"

export interface Tramo {
  readonly texto: string
  readonly marca: boolean
}

/** Corta un texto en tramos, marcando cada aparición de las cifras dadas. */
export const marcarCifras = (
  texto: string,
  literales: ReadonlyArray<string>
): ReadonlyArray<Tramo> => {
  const rangos = literales
    .flatMap((literal) =>
      aparicionesLiteralNumerico(texto, literal).map(
        (inicio) => [inicio, inicio + literal.length] as const
      )
    )
    .sort((a, b) => a[0] - b[0] || b[1] - a[1])
  const tramos: Array<Tramo> = []
  let cursor = 0
  for (const [inicio, fin] of rangos) {
    if (inicio < cursor) continue
    if (inicio > cursor)
      tramos.push({ texto: texto.slice(cursor, inicio), marca: false })
    tramos.push({ texto: texto.slice(inicio, fin), marca: true })
    cursor = fin
  }
  if (cursor < texto.length)
    tramos.push({ texto: texto.slice(cursor), marca: false })
  return tramos
}

const ELEMENTOS: Readonly<Record<string, string>> = {
  version: "div",
  p: "p",
  blockquote: "div",
  table: "table",
  thead: "thead",
  tbody: "tbody",
  tr: "tr",
  td: "td",
  th: "th",
  b: "strong",
  strong: "strong",
  i: "em",
  em: "em",
  sup: "sup",
  sub: "sub",
  br: "br",
}
const BLOQUES = new Set(["p", "table", "tr", "blockquote"])
const CLASE = /^[a-z0-9_]+$/
const INICIO = "irobopf-pasaje-inicio"
const FIN = "irobopf-pasaje-fin"

/**
 * Pinta el fragmento. `pasaje` son los bytes del pasaje dentro del
 * fragmento. Devuelve `null` si los bytes no son UTF-8 o XML válidos: el
 * papel no se inventa.
 */
export const pintarFragmentoXml = (
  bytes: ArrayBuffer,
  pasaje: { readonly inicio: number; readonly fin: number } | null,
  literales: ReadonlyArray<string>
): DocumentFragment | null => {
  const crudo = new Uint8Array(bytes)
  const decodificador = new TextDecoder("utf-8", { fatal: true })
  let texto: string
  try {
    texto =
      pasaje !== null &&
      pasaje.inicio >= 0 &&
      pasaje.inicio <= pasaje.fin &&
      pasaje.fin <= crudo.length
        ? `${decodificador.decode(crudo.subarray(0, pasaje.inicio))}<?${INICIO}?>${decodificador.decode(crudo.subarray(pasaje.inicio, pasaje.fin))}<?${FIN}?>${decodificador.decode(crudo.subarray(pasaje.fin))}`
        : decodificador.decode(crudo)
  } catch {
    return null
  }
  const documento = new DOMParser().parseFromString(
    `<raiz>${texto}</raiz>`,
    "application/xml"
  )
  if (documento.getElementsByTagName("parsererror").length > 0) return null

  let dentro = false
  const copiar = (origen: Node, destino: Node) => {
    for (const nodo of Array.from(origen.childNodes)) {
      if (nodo.nodeType === Node.PROCESSING_INSTRUCTION_NODE) {
        const objetivo = (nodo as ProcessingInstruction).target
        if (objetivo === INICIO) dentro = true
        if (objetivo === FIN) dentro = false
        continue
      }
      if (nodo.nodeType === Node.TEXT_NODE) {
        const contenido = nodo.textContent ?? ""
        if (!dentro || literales.length === 0) {
          destino.appendChild(document.createTextNode(contenido))
          continue
        }
        for (const tramo of marcarCifras(contenido, literales)) {
          if (!tramo.marca) {
            destino.appendChild(document.createTextNode(tramo.texto))
            continue
          }
          const marca = document.createElement("mark")
          marca.textContent = tramo.texto
          destino.appendChild(marca)
        }
        continue
      }
      if (nodo.nodeType !== Node.ELEMENT_NODE) continue
      const elemento = nodo as Element
      const nombre = elemento.localName
      const html = document.createElement(ELEMENTOS[nombre] ?? "span")
      const clase = elemento.getAttribute("class")
      if (clase !== null && CLASE.test(clase)) html.dataset.c = clase
      if (nombre === "blockquote") html.dataset.c = "nota"
      const empiezaDentro = dentro
      copiar(elemento, html)
      if (empiezaDentro && BLOQUES.has(nombre)) html.classList.add("en-pasaje")
      destino.appendChild(html)
    }
  }
  const salida = document.createDocumentFragment()
  copiar(documento.documentElement, salida)
  return salida
}
