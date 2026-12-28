import { Result } from "effect"

// Lectura de un bloque consolidado del BOE (API de datos abiertos) por
// intervalos de bytes. El intervalo es la cita exacta: el verificador
// comprueba que delimita elementos completos y bien anidados, que cae dentro
// de una <version> y que esa redacción es la vigente en la fecha citada.

// windows-1252 asigna un carácter a cada octeto: los índices de la cadena son
// desplazamientos en bytes, y las etiquetas, que son ASCII, se leen igual.
const comoOctetos = (bytes: Uint8Array) =>
  new TextDecoder("windows-1252").decode(bytes)
const utf8 = new TextDecoder("utf-8", { fatal: true })

export interface VersionXml {
  readonly idNorma: string
  readonly fechaPublicacion: string
  readonly fechaVigencia: string
  // Intervalo del elemento <version> completo, en bytes.
  readonly inicio: number
  readonly fin: number
}

const fechaIso = (aaaammdd: string | undefined) =>
  aaaammdd !== undefined && /^\d{8}$/.test(aaaammdd)
    ? `${aaaammdd.slice(0, 4)}-${aaaammdd.slice(4, 6)}-${aaaammdd.slice(6, 8)}`
    : null

export const versionesDelBloque = (
  bytes: Uint8Array
): Result.Result<ReadonlyArray<VersionXml>, string> => {
  const texto = comoOctetos(bytes)
  const versiones: Array<VersionXml> = []
  const apertura = /<version(\s[^<>]*)?>/g
  for (let m = apertura.exec(texto); m !== null; m = apertura.exec(texto)) {
    const atributos = new Map(
      Array.from((m[1] ?? "").matchAll(/([\w:-]+)="([^"]*)"/g), (a) => [
        a[1]!,
        a[2]!,
      ])
    )
    const cierre = texto.indexOf("</version>", apertura.lastIndex)
    const siguiente = texto.indexOf("<version", apertura.lastIndex)
    const idNorma = atributos.get("id_norma")
    const fechaPublicacion = fechaIso(atributos.get("fecha_publicacion"))
    const fechaVigencia = fechaIso(atributos.get("fecha_vigencia"))
    if (
      cierre === -1 ||
      (siguiente !== -1 && siguiente < cierre) ||
      idNorma === undefined ||
      fechaPublicacion === null ||
      fechaVigencia === null
    ) {
      return Result.fail(`<version> mal formada en el byte ${m.index}`)
    }
    versiones.push({
      idNorma,
      fechaPublicacion,
      fechaVigencia,
      inicio: m.index,
      fin: cierre + "</version>".length,
    })
  }
  return Result.succeed(versiones)
}

// Redacción vigente en una fecha: la última que entra en vigor ese día o
// antes. Dos redacciones con la misma fecha de vigencia hacen ambigua la cita.
export const versionVigenteEn = (
  versiones: ReadonlyArray<VersionXml>,
  fecha: string
): Result.Result<VersionXml, string> => {
  const anteriores = versiones.filter((v) => v.fechaVigencia <= fecha)
  const ultima = anteriores.reduce<VersionXml | undefined>(
    (mejor, v) =>
      mejor === undefined || v.fechaVigencia > mejor.fechaVigencia ? v : mejor,
    undefined
  )
  if (ultima === undefined) {
    return Result.fail(`ninguna redacción vigente el ${fecha}`)
  }
  if (
    anteriores.filter((v) => v.fechaVigencia === ultima.fechaVigencia).length >
    1
  ) {
    return Result.fail(
      `dos redacciones entran en vigor el ${ultima.fechaVigencia}: cita ambigua`
    )
  }
  return Result.succeed(ultima)
}

// Un Map y no un objeto: «&constructor;» no es una entidad de XML.
const ENTIDADES: ReadonlyMap<string, string> = new Map([
  ["lt", "<"],
  ["gt", ">"],
  ["amp", "&"],
  ["quot", '"'],
  ["apos", "'"],
])

const decodificarEntidades = (texto: string): Result.Result<string, string> => {
  let error: string | null = null
  const decodificado = texto.replace(
    /&([^;\s&]*);?/g,
    (entidad, nombre: string) => {
      const numerica = /^#(?:x([0-9a-fA-F]+)|(\d+))$/.exec(nombre)
      if (numerica !== null && entidad.endsWith(";")) {
        return String.fromCodePoint(
          Number.parseInt(
            numerica[1] ?? numerica[2]!,
            numerica[1] !== undefined ? 16 : 10
          )
        )
      }
      const simple = ENTIDADES.get(nombre)
      if (simple === undefined || !entidad.endsWith(";")) {
        error ??= `entidad no admitida «${entidad}»`
        return entidad
      }
      return simple
    }
  )
  return error === null ? Result.succeed(decodificado) : Result.fail(error)
}

const ETIQUETA =
  /<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+\s*=\s*"[^"<]*")*)\s*(\/?)>/y

// Elementos en línea: su etiqueta no separa palabras («<a>Ref.</a>.» se lee
// «Ref.»). Cualquier otra etiqueta (párrafo, celda, salto) separa con un espacio.
const EN_LINEA: ReadonlySet<string> = new Set([
  "a",
  "abbr",
  "b",
  "em",
  "i",
  "span",
  "strong",
  "sub",
  "sup",
  "u",
])

// lectura-xml-v1: el fragmento [inicio, fin) debe ser UTF-8 válido y una
// secuencia de elementos completos y bien anidados, sin comentarios, CDATA ni
// instrucciones de proceso. El literal quita las etiquetas en línea, cambia
// cualquier otra por un espacio, decodifica las entidades, colapsa los blancos
// en un espacio y recorta.
export const leerFragmentoXml = (
  bytes: Uint8Array,
  inicio: number,
  fin: number
): Result.Result<string, string> => {
  if (inicio < 0 || fin > bytes.length || inicio >= fin) {
    return Result.fail(`intervalo [${inicio}, ${fin}) fuera del documento`)
  }
  let fragmento: string
  try {
    fragmento = utf8.decode(bytes.subarray(inicio, fin))
  } catch {
    return Result.fail("el intervalo no es UTF-8 válido o corta un carácter")
  }
  if (!fragmento.startsWith("<") || !fragmento.endsWith(">")) {
    return Result.fail("el intervalo no empieza y acaba en una etiqueta")
  }
  const pila: Array<string> = []
  let texto = ""
  let posicion = 0
  while (posicion < fragmento.length) {
    const menor = fragmento.indexOf("<", posicion)
    if (menor === -1) {
      texto += fragmento.slice(posicion)
      break
    }
    texto += fragmento.slice(posicion, menor)
    ETIQUETA.lastIndex = menor
    const etiqueta = ETIQUETA.exec(fragmento)
    if (etiqueta === null) {
      return Result.fail(`marcado no admitido en el byte ${inicio + menor}`)
    }
    const [, barra, nombre, , autocierre] = etiqueta
    if (barra === "/") {
      if (pila.pop() !== nombre) {
        return Result.fail(`cierre </${nombre}> sin su apertura`)
      }
    } else if (autocierre !== "/") {
      pila.push(nombre!)
    }
    texto += EN_LINEA.has(nombre!) ? "" : " "
    posicion = ETIQUETA.lastIndex
    if (pila.length === 0 && posicion < fragmento.length && barra === "/") {
      // Entre elementos hermanos sólo puede haber blancos.
      const resto = fragmento.slice(posicion)
      const hastaSiguiente = resto.indexOf("<")
      if (
        /\S/.test(
          hastaSiguiente === -1 ? resto : resto.slice(0, hastaSiguiente)
        )
      ) {
        return Result.fail("texto suelto fuera de los elementos citados")
      }
    }
  }
  if (pila.length > 0) {
    return Result.fail(`<${pila.at(-1)}> sin cerrar dentro del intervalo`)
  }
  return Result.map(decodificarEntidades(texto), (decodificado) =>
    decodificado.replace(/\s+/g, " ").trim()
  )
}
