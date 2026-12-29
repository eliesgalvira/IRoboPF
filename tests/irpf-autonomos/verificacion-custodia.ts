// Reverificación de una evidencia contra los bytes del XML del BOE.
//
// La gramática que se usa es la de los dos formatos del BOE, no una
// búsqueda aproximada:
// - Consolidación: `<bloque id>` contiene `<version id_norma fecha_vigencia>`;
//   ni bloques ni versiones se anidan.
// - Diario: los artículos y disposiciones empiezan en `<p class="articulo">`
//   y los anexos en `<p class="anexo_num">`, y llegan hasta el siguiente
//   encabezado de esas clases. Dentro de un anexo, cada nivel de la ruta
//   («ANEXO II › Epígrafe I.A.E.: 721.2») acota el anterior.
// Las tablas se leen fila a fila (`<tr>`) dentro de cada `<table>`.
import { Option } from "effect"

import {
  SEPARADOR_CELDAS,
  SEPARADOR_ENCABEZADOS,
  SEPARADOR_FIN_SECCION,
  type EdicionBoe,
  type EvidenciaBoe,
} from "../../lib/dominio/irpf/autonomos/evidencia"

interface TablaLeida {
  readonly filas: ReadonlyArray<ReadonlyArray<string>>
}

export interface SeccionLeida {
  readonly texto: string
  readonly tablas: ReadonlyArray<TablaLeida>
}

const ENTIDADES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
}

export const normalizarTextoXml = (fragmento: string): string =>
  fragmento
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#\d+|#x[0-9a-fA-F]+|[a-z]+);/g, (entidad, nombre: string) => {
      if (nombre.startsWith("#x")) {
        return String.fromCodePoint(Number.parseInt(nombre.slice(2), 16))
      }
      if (nombre.startsWith("#")) {
        return String.fromCodePoint(Number.parseInt(nombre.slice(1), 10))
      }
      return ENTIDADES[nombre] ?? entidad
    })
    .replace(/\s+/g, " ")
    .trim()

// Solo cuentan las filas de datos (`<td>`); las de encabezado (`<th>`) no.
const leerTablas = (fragmento: string): ReadonlyArray<TablaLeida> =>
  Array.from(fragmento.matchAll(/<table\b[\s\S]*?<\/table>/g), ([tabla]) => ({
    filas: Array.from(tabla.matchAll(/<tr\b[\s\S]*?<\/tr>/g), ([fila]) => fila)
      .filter((fila) => /<td\b/.test(fila))
      .map((fila) =>
        Array.from(fila.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g), (celda) =>
          normalizarTextoXml(celda[1] ?? "")
        )
      ),
  }))

const leerSeccion = (fragmento: string): SeccionLeida => ({
  texto: normalizarTextoXml(fragmento),
  tablas: leerTablas(fragmento),
})

const filaDeDatos = (
  tabla: TablaLeida,
  fila: number
): Option.Option<ReadonlyArray<string>> =>
  Option.fromNullishOr(tabla.filas[fila - 1])

export const extraerBloqueConsolidado = (
  xml: string,
  bloque: string,
  fechaVigencia: string
): Option.Option<SeccionLeida> => {
  const inicio = xml.indexOf(`<bloque id="${bloque}"`)
  if (inicio < 0) return Option.none()
  const fin = xml.indexOf("</bloque>", inicio)
  const contenido = xml.slice(inicio, fin < 0 ? undefined : fin)
  const fecha = fechaVigencia.replaceAll("-", "")
  for (const version of contenido.matchAll(
    /<version ([^>]*)>([\s\S]*?)<\/version>/g
  )) {
    if ((version[1] ?? "").includes(`fecha_vigencia="${fecha}"`)) {
      return Option.some(leerSeccion(version[2] ?? ""))
    }
  }
  return Option.none()
}

interface Tramo {
  readonly inicio: number
  readonly fin: number
}

// Primer nivel: cada artículo o disposición (`<p class="articulo">`) y cada
// anexo (`<p class="anexo_num">`) llega hasta el siguiente encabezado de esas
// clases o hasta el final del texto.
const seccionPrincipal = (
  xml: string,
  encabezado: string
): Option.Option<Tramo> => {
  const encabezados = Array.from(
    xml.matchAll(/<p class="(?:articulo|anexo_num)">([\s\S]*?)<\/p>/g),
    (coincidencia) => ({
      posicion: coincidencia.index,
      fin: coincidencia.index + coincidencia[0].length,
      texto: normalizarTextoXml(coincidencia[1] ?? ""),
    })
  )
  const indice = encabezados.findIndex((actual) =>
    actual.texto.startsWith(encabezado)
  )
  const actual = encabezados[indice]
  if (actual === undefined) return Option.none()
  const fin =
    encabezados[indice + 1]?.posicion ?? xml.indexOf("</texto>", actual.fin)
  return Option.some({
    inicio: actual.posicion,
    fin: fin < 0 ? xml.length : fin,
  })
}

// Numeración de los apartados de un anexo, de mayor a menor rango:
// «3. », «2.3 », «a) », «a.2) », «1.º ».
const RANGOS = [
  /^\d+\.\s/,
  /^\d+\.\d+\.?\s/,
  /^[a-z]\)\s/,
  /^[a-z]\.\d+\)\s/,
  /^\d+\.º\s/,
] as const

const rango = (texto: string): number | null => {
  const indice = RANGOS.findIndex((patron) => patron.test(texto))
  return indice < 0 ? null : indice
}

// Niveles siguientes, dentro del anterior. El encabezado es el único párrafo
// o celda cuyo texto empieza así. Si está dentro de una tabla (su leyenda o
// su primera celda), la sección es esa tabla. Si no, llega hasta el siguiente
// párrafo de su clase con una numeración del mismo rango o superior, o sin
// numeración si el encabezado tampoco la lleva. Con «A … B», la sección va del
// único encabezado A hasta el primer elemento siguiente que empieza por B.
const subseccion = (
  xml: string,
  dentro: Tramo,
  encabezado: string
): Option.Option<Tramo> => {
  const elementos = Array.from(
    xml
      .slice(dentro.inicio, dentro.fin)
      .matchAll(/<(p|td)\b([^>]*)>([\s\S]*?)<\/\1>/g),
    (coincidencia) => ({
      posicion: dentro.inicio + coincidencia.index,
      fin: dentro.inicio + coincidencia.index + coincidencia[0].length,
      etiqueta: coincidencia[1],
      atributos: coincidencia[2] ?? "",
      texto: normalizarTextoXml(coincidencia[3] ?? ""),
    })
  )
  const [desde = "", hasta] = encabezado.split(SEPARADOR_FIN_SECCION)
  const candidatos = elementos.filter((e) => e.texto.startsWith(desde))
  const [actual] = candidatos
  if (actual === undefined || candidatos.length > 1) return Option.none()
  if (hasta !== undefined) {
    const fin = elementos.find(
      (e) => e.posicion > actual.posicion && e.texto.startsWith(hasta)
    )
    return fin === undefined
      ? Option.none()
      : Option.some({ inicio: actual.posicion, fin: fin.posicion })
  }
  const tabla = xml.lastIndexOf("<table", actual.posicion)
  if (
    tabla >= dentro.inicio &&
    tabla > xml.lastIndexOf("</table>", actual.posicion)
  ) {
    const cierre = xml.indexOf("</table>", actual.fin)
    return cierre < 0 || cierre > dentro.fin
      ? Option.none()
      : Option.some({ inicio: tabla, fin: cierre + "</table>".length })
  }
  const propio = rango(actual.texto)
  const siguiente = elementos.find(
    (e) =>
      e.posicion > actual.posicion &&
      e.etiqueta === "p" &&
      e.atributos === actual.atributos &&
      (propio === null
        ? rango(e.texto) === null
        : (rango(e.texto) ?? Number.POSITIVE_INFINITY) <= propio)
  )
  return Option.some({
    inicio: actual.posicion,
    fin: siguiente?.posicion ?? dentro.fin,
  })
}

export const extraerSeccionDiario = (
  xml: string,
  encabezado: string
): Option.Option<SeccionLeida> => {
  const [principal = "", ...resto] = encabezado.split(SEPARADOR_ENCABEZADOS)
  return resto
    .reduce(
      (tramo, siguiente) =>
        Option.flatMap(tramo, (dentro) => subseccion(xml, dentro, siguiente)),
      seccionPrincipal(xml, principal)
    )
    .pipe(Option.map(({ inicio, fin }) => leerSeccion(xml.slice(inicio, fin))))
}

export type ResultadoVerificacion =
  | { readonly _tag: "Verificada" }
  | {
      readonly _tag: "Rechazada"
      readonly motivo: string
    }

const rechazada = (motivo: string): ResultadoVerificacion => ({
  _tag: "Rechazada",
  motivo,
})

export const verificarEvidencia = ({
  xml,
  huella,
  edicion,
  evidencia,
}: {
  readonly xml: string
  readonly huella: string
  readonly edicion: EdicionBoe
  readonly evidencia: EvidenciaBoe
}): ResultadoVerificacion => {
  if (huella !== evidencia.documentoSha256) {
    return rechazada(`huella ${huella} distinta de la evidencia`)
  }
  if (edicion.documentoSha256 !== evidencia.documentoSha256) {
    return rechazada("la edición no corresponde a la evidencia")
  }
  const { localizador } = evidencia
  const seccion =
    edicion.funcion === "consolidacion"
      ? localizador.fechaVigencia === null
        ? Option.none<SeccionLeida>()
        : extraerBloqueConsolidado(
            xml,
            localizador.bloque,
            localizador.fechaVigencia
          )
      : extraerSeccionDiario(xml, localizador.bloque)
  if (Option.isNone(seccion)) {
    return rechazada(`bloque ${localizador.bloque} no localizado`)
  }
  if (localizador.tabla !== null && localizador.fila !== null) {
    const tabla = seccion.value.tablas[localizador.tabla - 1]
    if (tabla === undefined) {
      return rechazada(`tabla ${localizador.tabla} inexistente`)
    }
    const fila = filaDeDatos(tabla, localizador.fila)
    if (Option.isNone(fila)) {
      return rechazada(`fila ${localizador.fila} inexistente`)
    }
    const leida = fila.value.join(SEPARADOR_CELDAS)
    return leida === evidencia.literal
      ? { _tag: "Verificada" }
      : rechazada(`fila leída «${leida}»`)
  }
  return seccion.value.texto.includes(normalizarTextoXml(evidencia.literal))
    ? { _tag: "Verificada" }
    : rechazada("literal ausente en el bloque")
}
