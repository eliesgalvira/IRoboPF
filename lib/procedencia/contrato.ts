import { Schema } from "effect"

import { DECIMAL } from "./aritmetica"
import { Sha256 } from "./sha256"

// Contrato único de procedencia verificable. Cuatro entidades encadenadas por
// identidad, de los bytes oficiales al paso del cálculo:
//
//   DocumentoOficial (clave: SHA-256 de los bytes íntegros publicados)
//     ← Facsimil (recorte reproducible de esos bytes, con su propia huella)
//       ← Pasaje (localizador exacto + literal + facsímil que lo contiene)
//         ← Paso (operación, entradas, salida y el papel de cada pasaje)
//
// El manifiesto sólo declara. Que algo esté verificado lo decide el
// verificador en cada ejecución; ningún campo de este contrato lo afirma.

const Texto = Schema.String.check(
  Schema.makeFilter((texto: string) =>
    texto.trim() === texto && texto.length > 0
      ? true
      : "texto vacío o con espacios en los extremos"
  )
)

const diasDelMes = (anio: number, mes: number) =>
  mes === 2
    ? (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0
      ? 29
      : 28
    : [4, 6, 9, 11].includes(mes)
      ? 30
      : 31

// Fecha civil ISO 8601 (AAAA-MM-DD) que existe en el calendario.
export const FechaIso = Schema.String.check(
  Schema.makeFilter((texto: string) => {
    const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto)
    if (partes === null) return "fecha no ISO 8601 (AAAA-MM-DD)"
    const [anio, mes, dia] = [partes[1], partes[2], partes[3]].map(Number) as [
      number,
      number,
      number,
    ]
    return mes >= 1 && mes <= 12 && dia >= 1 && dia <= diasDelMes(anio, mes)
      ? true
      : "fecha inexistente"
  })
).pipe(Schema.brand("FechaIso"))
export type FechaIso = typeof FechaIso.Type

export type Autoridad = "BOE" | "AEAT"

// Sede oficial de cada autoridad. Un Map y no un objeto: «constructor» o
// «toString» no son hosts de nadie.
const HOSTS_OFICIALES: ReadonlyMap<string, Autoridad> = new Map([
  ["www.boe.es", "BOE"],
  ["sede.agenciatributaria.gob.es", "AEAT"],
])

// URL https de una sede oficial, sin credenciales, consulta ni fragmento: la
// dirección canónica de unos bytes, no una vista de ellos.
export const UrlOficial = Schema.String.check(
  Schema.makeFilter((texto: string) => {
    if (!URL.canParse(texto)) return "URL no válida"
    const url = new URL(texto)
    return url.protocol === "https:" &&
      HOSTS_OFICIALES.has(url.host) &&
      url.username === "" &&
      url.password === "" &&
      url.search === "" &&
      url.hash === "" &&
      url.href === texto
      ? true
      : "URL fuera de las sedes oficiales admitidas o no canónica"
  })
).pipe(Schema.brand("UrlOficial"))
export type UrlOficial = typeof UrlOficial.Type

export const autoridadDeUrl = (url: UrlOficial): Autoridad | undefined =>
  HOSTS_OFICIALES.get(new URL(url).host)

export const IdOficialBoe = Schema.String.check(
  Schema.isPattern(/^BOE-A-\d{4}-\d+$/)
).pipe(Schema.brand("IdOficialBoe"))

const Slug = Schema.String.check(
  Schema.isPattern(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/)
)
export const IdFacsimil = Slug.pipe(Schema.brand("IdFacsimil"))
export type IdFacsimil = typeof IdFacsimil.Type
export const IdPasaje = Slug.pipe(Schema.brand("IdPasaje"))
export type IdPasaje = typeof IdPasaje.Type
export const IdPaso = Slug.pipe(Schema.brand("IdPaso"))
export type IdPaso = typeof IdPaso.Type
// Nombre de una entrada o de una línea de operación dentro de un paso; es el
// identificador que usan las expresiones (sin guiones, que serían restas).
const PATRON_VALOR = /^[a-z][a-z0-9]*$/
export const IdValor = Schema.String.check(Schema.isPattern(PATRON_VALOR)).pipe(
  Schema.brand("IdValor")
)
export type IdValor = typeof IdValor.Type
// Entidad del cálculo a la que pertenece un paso: «modelo-100/2013/casilla-460».
export const RutaEntidad = Schema.String.check(
  Schema.isPattern(/^[a-z0-9-]+(?:\/[a-z0-9-]+)+$/)
).pipe(Schema.brand("RutaEntidad"))
export type RutaEntidad = typeof RutaEntidad.Type

export const Decimal = Schema.String.check(Schema.isPattern(DECIMAL)).pipe(
  Schema.brand("Decimal")
)
export type Decimal = typeof Decimal.Type

const Entero = (minimo: number) =>
  Schema.Int.check(Schema.isGreaterThanOrEqualTo(minimo))

// ─── Documento oficial ──────────────────────────────────────────────────────

export const DocumentoOficial = Schema.Struct({
  formato: Schema.Literals(["pdf", "xml"]),
  bytes: Entero(1),
  autoridad: Schema.Literals(["BOE", "AEAT"]),
  // Una edición distinta (otro soporte, otra consolidación) son otros bytes y
  // por tanto otro documento, aunque el texto jurídico coincida.
  edicion: Schema.Literals([
    "publicacion-oficial",
    "texto-consolidado",
    "manual-de-campana",
  ]),
  idOficial: IdOficialBoe,
  titulo: Texto,
  url: UrlOficial,
  fechaPublicacion: FechaIso,
  // Vigencia general de la disposición publicada. La de un precepto concreto
  // en un texto consolidado va en el localizador del pasaje.
  vigencia: Schema.Struct({
    desde: FechaIso,
    hasta: Schema.NullOr(FechaIso),
  }),
  // Día en que se obtuvieron estos bytes de la URL.
  capturadoEl: FechaIso,
}).check(
  Schema.makeFilter(
    (documento: {
      readonly autoridad: Autoridad
      readonly idOficial: string
      readonly url: UrlOficial
    }) => {
      // La URL es de la sede de la autoridad declarada, y un identificador
      // «BOE-A-…» es del BOE y su URL lo nombra en un segmento de la ruta.
      if (autoridadDeUrl(documento.url) !== documento.autoridad) {
        return `la URL no es de la sede de ${documento.autoridad}`
      }
      if (documento.autoridad !== "BOE") {
        return `${documento.idOficial} es un identificador del BOE, no de ${documento.autoridad}`
      }
      const segmentos = new URL(documento.url).pathname.split("/")
      return segmentos.some(
        (s) =>
          s === documento.idOficial ||
          s === `${documento.idOficial}.pdf` ||
          s === `${documento.idOficial}.xml`
      )
        ? true
        : `la URL no nombra ${documento.idOficial}`
    }
  )
)
export type DocumentoOficial = typeof DocumentoOficial.Type

// ─── Geometría y localizadores ──────────────────────────────────────────────

// Rectángulo en puntos PDF (1/72 de pulgada) sobre la página visible (CropBox)
// sin rotar, con origen arriba a la izquierda y la y creciendo hacia abajo:
// el sistema del viewport de pdf.js y del mapa de bits de PDFium a escala 1.
export const Caja = Schema.Struct({
  x0: Entero(0),
  y0: Entero(0),
  x1: Entero(1),
  y1: Entero(1),
}).check(
  Schema.makeFilter(
    (caja: { x0: number; y0: number; x1: number; y1: number }) =>
      caja.x0 < caja.x1 && caja.y0 < caja.y1 ? true : "caja vacía o invertida"
  )
)
export type Caja = typeof Caja.Type

export const contiene = (exterior: Caja, interior: Caja) =>
  exterior.x0 <= interior.x0 &&
  exterior.y0 <= interior.y0 &&
  interior.x1 <= exterior.x1 &&
  interior.y1 <= exterior.y1

export const LocalizadorPdf = Schema.Struct({
  tipo: Schema.Literal("pdf"),
  // Página del fichero, desde 1.
  pagina: Entero(1),
  // Página impresa del diario («Pág. 25113») y referencia humana del pasaje.
  paginaImpresa: Texto,
  referencia: Texto,
  caja: Caja,
})
export type LocalizadorPdf = typeof LocalizadorPdf.Type

export const VersionConsolidada = Schema.Struct({
  idNorma: IdOficialBoe,
  fechaPublicacion: FechaIso,
  fechaVigencia: FechaIso,
})
export type VersionConsolidada = typeof VersionConsolidada.Type

export const LocalizadorXml = Schema.Struct({
  tipo: Schema.Literal("xml"),
  // Intervalo [inicio, fin) en bytes del documento: un elemento completo.
  inicio: Entero(0),
  fin: Entero(1),
  referencia: Texto,
  // Redacción del texto consolidado que contiene el intervalo y fecha de
  // devengo para la que se cita: debe ser la redacción vigente ese día.
  version: VersionConsolidada,
  vigenteEn: FechaIso,
})
export type LocalizadorXml = typeof LocalizadorXml.Type

// ─── Facsímil ───────────────────────────────────────────────────────────────

// Recorte de una página renderizado con PDFium compilado a WebAssembly, a una
// escala entera de píxeles por punto y codificado en PNG determinista: los
// mismos bytes oficiales producen los mismos bytes de imagen en cualquier
// máquina, así que el verificador puede volver a derivarlo y compararlo.
export const FacsimilPdf = Schema.Struct({
  tipo: Schema.Literal("recorte-pdf"),
  documento: Sha256,
  pagina: Entero(1),
  encuadre: Caja,
  escala: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 8 })),
  sha256: Sha256,
  bytes: Entero(1),
})
export type FacsimilPdf = typeof FacsimilPdf.Type

// Fragmento literal de un XML oficial: los bytes [inicio, fin) tal cual.
export const FacsimilXml = Schema.Struct({
  tipo: Schema.Literal("fragmento-xml"),
  documento: Sha256,
  inicio: Entero(0),
  fin: Entero(1),
  sha256: Sha256,
})
export type FacsimilXml = typeof FacsimilXml.Type

export const Facsimil = Schema.Union([FacsimilPdf, FacsimilXml])
export type Facsimil = typeof Facsimil.Type

export const extensionDeFacsimil = (facsimil: Facsimil) =>
  facsimil.tipo === "recorte-pdf" ? "png" : "xml"

// Ruta del fichero sellado, relativa a lib/procedencia: el nombre es la huella.
export const rutaDeFacsimil = (facsimil: Facsimil) =>
  `facsimiles/${facsimil.sha256}.${extensionDeFacsimil(facsimil)}`

// ─── Pasaje ─────────────────────────────────────────────────────────────────

export const Pasaje = Schema.Struct({
  documento: Sha256,
  facsimil: IdFacsimil,
  localizador: Schema.Union([LocalizadorPdf, LocalizadorXml]),
  // Lectura literal del localizador con el algoritmo declarado en el
  // manifiesto («lectura-pdf-v1» o «lectura-xml-v1»).
  literal: Texto,
})
export type Pasaje = typeof Pasaje.Type

// ─── Paso con procedencia ───────────────────────────────────────────────────

export const OrigenEntrada = Schema.Union([
  // Hecho dado por el supuesto: no procede de un documento oficial y la ficha
  // lo presenta como tal. El paso sólo puede certificarse condicionado a él.
  Schema.Struct({ tipo: Schema.Literal("dato-del-supuesto"), nota: Texto }),
  // Salida de otro paso: su exacto o su importe cuantizado. El valor de la
  // entrada debe ser exactamente esa salida.
  Schema.Struct({
    tipo: Schema.Literal("paso"),
    paso: IdPaso,
    salida: Schema.Literals(["exacto", "cuantizado"]),
  }),
])
export type OrigenEntrada = typeof OrigenEntrada.Type

export const Entrada = Schema.Struct({
  etiqueta: Texto,
  valor: Decimal,
  unidad: Schema.Literal("EUR"),
  origen: OrigenEntrada,
})
export type Entrada = typeof Entrada.Type

// Cada número de una expresión debe venir de un pasaje en el que aparece
// literalmente; «literal» es la grafía impresa («6.000», «10,50»).
export const Constante = Schema.Struct({
  valor: Texto,
  pasaje: IdPasaje,
  literal: Texto,
})
export type Constante = typeof Constante.Type

export const LineaOperacion = Schema.Struct({
  id: IdValor,
  descripcion: Texto,
  expresion: Texto,
  resultado: Decimal,
  constantes: Schema.Array(Constante),
})
export type LineaOperacion = typeof LineaOperacion.Type

export const ReglaRedondeo = Schema.Literals([
  "mitad-alejandose-de-cero",
  "mitad-al-par",
])

export const Cuantizacion = Schema.Union([
  // Sin fundamento oficial localizado: el importe declarable no se afirma.
  Schema.Struct({
    estado: Schema.Literal("pendiente"),
    motivo: Texto,
    candidatos: Schema.Array(
      Schema.Struct({ regla: ReglaRedondeo, importe: Decimal })
    ),
  }),
  // Cada fundamento es un pasaje con soporte «cuantizacion» en el paso y el
  // fragmento de su literal que fija el redondeo.
  Schema.Struct({
    estado: Schema.Literal("documentada"),
    regla: ReglaRedondeo,
    importe: Decimal,
    fundamentos: Schema.Array(
      Schema.Struct({ pasaje: IdPasaje, fragmento: Texto })
    ),
  }),
])
export type Cuantizacion = typeof Cuantizacion.Type

export const Soporte = Schema.Struct({
  rol: Schema.Literals([
    // Qué es la casilla o magnitud que el paso calcula.
    "definicion",
    // Qué es cada operando.
    "operando",
    // Adónde va el resultado: fija gravamen, parte o encadenamiento.
    "encadenamiento",
    // Norma que fija la operación o sus constantes.
    "regla",
    // Vigencia temporal de la norma en el devengo del supuesto.
    "vigencia",
    // Regla de redondeo del importe (fundamento de una cuantización documentada).
    "cuantizacion",
  ]),
  pasaje: IdPasaje,
  nota: Texto,
})
export type Soporte = typeof Soporte.Type

export const PasoConProcedencia = Schema.Struct({
  entidad: RutaEntidad,
  titulo: Texto,
  supuesto: Schema.Struct({ id: Texto, descripcion: Texto }),
  // Fecha de devengo del paso: cada pasaje de un texto consolidado que cite se
  // lee en la redacción vigente ese día.
  devengo: FechaIso,
  entradas: Schema.Record(
    Schema.String.check(Schema.isPattern(PATRON_VALOR)),
    Entrada
  ),
  operacion: Schema.Array(LineaOperacion),
  // La salida exacta es la última línea de la operación.
  cuantizacion: Cuantizacion,
  soportes: Schema.Array(Soporte),
})
export type PasoConProcedencia = typeof PasoConProcedencia.Type

// ─── Manifiesto ─────────────────────────────────────────────────────────────

export const Herramientas = Schema.Struct({
  // Lector del texto de un PDF: versión exacta y algoritmo de lectura.
  lecturaPdf: Schema.Struct({
    paquete: Schema.Literal("pdfjs-dist"),
    version: Texto,
    algoritmo: Schema.Literal("lectura-pdf-v1"),
  }),
  // Renderizador de facsímiles: huella del binario WebAssembly que pinta.
  renderizadoPdf: Schema.Struct({
    paquete: Schema.Literal("@hyzyla/pdfium"),
    version: Texto,
    wasmSha256: Sha256,
    codificacion: Schema.Literal("png-rgb8-filtro0-zlib9"),
  }),
  lecturaXml: Schema.Struct({ algoritmo: Schema.Literal("lectura-xml-v1") }),
})
export type Herramientas = typeof Herramientas.Type

// Las claves de los registros llevan el mismo patrón que los identificadores
// pero sin marca, para que cualquier referencia (marcada) sirva de índice.
const ClaveSha256 = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/))

export const Manifiesto = Schema.Struct({
  version: Schema.Literal(1),
  herramientas: Herramientas,
  documentos: Schema.Record(ClaveSha256, DocumentoOficial),
  facsimiles: Schema.Record(Slug, Facsimil),
  pasajes: Schema.Record(Slug, Pasaje),
  pasos: Schema.Record(Slug, PasoConProcedencia),
})
export type Manifiesto = typeof Manifiesto.Type
