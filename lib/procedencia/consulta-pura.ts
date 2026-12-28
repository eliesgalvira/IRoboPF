/**
 * Índice puro y sin dependencias de Node sobre el manifiesto sellado de
 * `lib/procedencia/manifiesto.json`.
 *
 * Permite resolver pasajes BOE, artículos, casillas del Modelo 100, vigencias,
 * URLs oficiales de `boe.es`, huellas SHA-256, facsímiles y fichas selladas
 * tanto en navegador (grafo de procedencia / `auditar`) como en la CLI (`ley`)
 * y el servidor MCP (`citar_ley`).
 */
import type { AnioFiscal } from "../dominio/normativa/anio-fiscal"
import {
  correspondenciaAnualModelo100,
  type ConceptoModelo100,
} from "../dominio/irpf/cuotas/casilla-modelo-100"
import { aparicionesLiteralNumerico } from "./aritmetica"
import { rutaDeFacsimil, type Facsimil } from "./contrato"
import { rutaDeFicha } from "./ficha"
import manifiestoDatos from "./manifiesto.json"

export interface FacsimilReferencia {
  readonly id: string
  readonly tipo: "recorte-pdf" | "fragmento-xml"
  readonly fichero: string
  readonly sha256: string
}

export interface VigenciaNormativa {
  readonly desde: string
  readonly hasta: string | null
  readonly vigenteEn: string | null
}

/**
 * Referencia legal estructurada anclada al BOE (pasaje sellado en
 * `lib/procedencia/` o precepto consolidado oficial de `boe.es`).
 */
export interface ReferenciaLegalBoe {
  readonly idPasaje: string | null
  readonly idDocumentoBoe: string
  readonly precepto: string
  readonly tituloNorma: string
  readonly urlOficial: string
  readonly vigencia: VigenciaNormativa
  readonly sha256Documento: string | null
  readonly literal: string | null
  readonly facsimil: FacsimilReferencia | null
  readonly ficha: string | null
}

export interface ConsultaProcedenciaLegal {
  readonly pasaje?: string
  readonly casilla?: string
  readonly articulo?: string
  readonly texto?: string
  readonly ejercicio?: AnioFiscal
}

export interface ResultadoConsultaLegal {
  readonly origen: "pasaje_sellado" | "orden_modelo_100"
  readonly coincidencia: string
  readonly referencia: ReferenciaLegalBoe
  readonly pasosRelacionados: ReadonlyArray<string>
  readonly conceptoModelo100: ConceptoModelo100 | null
  readonly casillaModelo100: string | null
}

interface DocumentoCrudo {
  readonly formato: "pdf" | "xml"
  readonly bytes: number
  readonly autoridad: "BOE" | "AEAT"
  readonly edicion: string
  readonly idOficial: string
  readonly titulo: string
  readonly url: string
  readonly fechaPublicacion: string
  readonly vigencia: {
    readonly desde: string
    readonly hasta: string | null
  }
  readonly capturadoEl: string
}

interface CajaCruda {
  readonly x0: number
  readonly y0: number
  readonly x1: number
  readonly y1: number
}

interface LocalizadorPdfCrudo {
  readonly tipo: "pdf"
  readonly pagina: number
  readonly paginaImpresa: string
  readonly referencia: string
  readonly caja: CajaCruda
}

interface LocalizadorXmlCrudo {
  readonly tipo: "xml"
  readonly inicio: number
  readonly fin: number
  readonly referencia: string
  readonly version: {
    readonly idNorma: string
    readonly fechaPublicacion: string
    readonly fechaVigencia: string
  }
  readonly vigenteEn: string
}

interface PasajeCrudo {
  readonly documento: string
  readonly facsimil: string
  readonly localizador: LocalizadorPdfCrudo | LocalizadorXmlCrudo
  readonly literal: string
}

interface PasoCrudo {
  readonly entidad: string
  readonly titulo: string
  readonly devengo: string
  readonly soportes: ReadonlyArray<{
    readonly pasaje: string
    readonly rol: string
    readonly nota: string
  }>
  readonly operacion: ReadonlyArray<{
    readonly descripcion: string
    readonly constantes: ReadonlyArray<{
      readonly pasaje: string
      readonly valor: string
      readonly literal: string
    }>
  }>
}

const MANIFIESTO = manifiestoDatos as unknown as {
  readonly documentos: Readonly<Record<string, DocumentoCrudo>>
  readonly facsimiles: Readonly<Record<string, Facsimil>>
  readonly pasajes: Readonly<Record<string, PasajeCrudo>>
  readonly pasos: Readonly<Record<string, PasoCrudo>>
}

const PASOS_POR_PASAJE: ReadonlyMap<string, ReadonlyArray<string>> = (() => {
  const mapa = new Map<string, Set<string>>()
  for (const [pasoId, paso] of Object.entries(MANIFIESTO.pasos)) {
    const ids = new Set<string>([
      ...paso.soportes.map((s) => s.pasaje),
      ...paso.operacion.flatMap((l) => l.constantes.map((c) => c.pasaje)),
    ])
    for (const idPasaje of ids) {
      const conjunto = mapa.get(idPasaje) ?? new Set<string>()
      conjunto.add(pasoId)
      mapa.set(idPasaje, conjunto)
    }
  }
  return new Map(
    [...mapa.entries()].map(([idPasaje, pasos]) => [
      idPasaje,
      [...pasos].sort(),
    ])
  )
})()

const construirReferenciaDesdePasaje = (
  idPasaje: string
): ReferenciaLegalBoe | null => {
  const pasaje = MANIFIESTO.pasajes[idPasaje]
  if (pasaje === undefined) return null
  const documento = MANIFIESTO.documentos[pasaje.documento]
  if (documento === undefined) return null
  const facsimil = MANIFIESTO.facsimiles[pasaje.facsimil]
  const pasosRelacionados = PASOS_POR_PASAJE.get(idPasaje) ?? []
  const primerPaso = pasosRelacionados[0]

  const urlOficial =
    pasaje.localizador.tipo === "pdf"
      ? `${documento.url}#page=${pasaje.localizador.pagina}`
      : documento.url

  const vigencia: VigenciaNormativa =
    pasaje.localizador.tipo === "xml"
      ? {
          desde: pasaje.localizador.version.fechaVigencia,
          hasta: documento.vigencia.hasta,
          vigenteEn: pasaje.localizador.vigenteEn,
        }
      : {
          desde: documento.vigencia.desde,
          hasta: documento.vigencia.hasta,
          vigenteEn: null,
        }

  return {
    idPasaje,
    idDocumentoBoe: documento.idOficial,
    precepto: pasaje.localizador.referencia,
    tituloNorma: documento.titulo,
    urlOficial,
    vigencia,
    sha256Documento: pasaje.documento,
    literal: pasaje.literal,
    facsimil:
      facsimil === undefined
        ? null
        : {
            id: pasaje.facsimil,
            tipo: facsimil.tipo,
            fichero: rutaDeFacsimil(facsimil),
            sha256: facsimil.sha256,
          },
    ficha: primerPaso === undefined ? null : rutaDeFicha(primerPaso),
  }
}

const INDICE_PASAJES: ReadonlyMap<string, ReferenciaLegalBoe> = new Map(
  Object.keys(MANIFIESTO.pasajes).flatMap((idPasaje) => {
    const ref = construirReferenciaDesdePasaje(idPasaje)
    return ref === null ? [] : [[idPasaje, ref] as const]
  })
)

export const obtenerPasajeLegal = (
  idPasaje: string
): ReferenciaLegalBoe | null => INDICE_PASAJES.get(idPasaje) ?? null

export const listarPasajesLegales = (): ReadonlyArray<ReferenciaLegalBoe> => [
  ...INDICE_PASAJES.values(),
]

export const pasosDePasajeLegal = (idPasaje: string): ReadonlyArray<string> =>
  PASOS_POR_PASAJE.get(idPasaje) ?? []

/** Documento oficial sellado: la edición exacta cuya huella guarda el manifiesto. */
export interface DocumentoLegal {
  readonly sha256: string
  readonly formato: "pdf" | "xml"
  readonly bytes: number
  readonly edicion: string
  readonly idOficial: string
  readonly titulo: string
  readonly url: string
  readonly fechaPublicacion: string
  readonly capturadoEl: string
}

export const obtenerDocumentoLegal = (
  sha256: string
): DocumentoLegal | null => {
  const documento = MANIFIESTO.documentos[sha256]
  return documento === undefined
    ? null
    : {
        sha256,
        formato: documento.formato,
        bytes: documento.bytes,
        edicion: documento.edicion,
        idOficial: documento.idOficial,
        titulo: documento.titulo,
        url: documento.url,
        fechaPublicacion: documento.fechaPublicacion,
        capturadoEl: documento.capturadoEl,
      }
}

/**
 * Número de un paso sellado atado al fragmento del literal de un pasaje que
 * lo imprime, con la posición de cada aparición en ese literal (la misma
 * regla con la que el manifiesto comprueba que está).
 */
export interface ConstanteDePasaje {
  readonly paso: string
  readonly tituloPaso: string
  readonly linea: string
  readonly valor: string
  readonly literal: string
  readonly posiciones: ReadonlyArray<number>
}

export const constantesDePasajeLegal = (
  idPasaje: string
): ReadonlyArray<ConstanteDePasaje> => {
  const pasaje = MANIFIESTO.pasajes[idPasaje]
  if (pasaje === undefined) return []
  return Object.entries(MANIFIESTO.pasos)
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([paso, datos]) =>
      datos.operacion.flatMap((linea) =>
        linea.constantes
          .filter((c) => c.pasaje === idPasaje)
          .map((c) => ({
            paso,
            tituloPaso: datos.titulo,
            linea: linea.descripcion,
            valor: c.valor,
            literal: c.literal,
            posiciones: aparicionesLiteralNumerico(pasaje.literal, c.literal),
          }))
      )
    )
}

/**
 * Dónde está el pasaje dentro de su facsímil: el recuadro sobre el recorte
 * del PDF (en puntos, junto al encuadre del recorte) o el intervalo de bytes
 * dentro del fragmento XML, que es una porción literal del mismo original.
 */
export type UbicacionDePasaje =
  | {
      readonly tipo: "recorte-pdf"
      readonly pagina: number
      readonly paginaImpresa: string
      readonly encuadre: CajaCruda
      readonly caja: CajaCruda
    }
  | {
      readonly tipo: "fragmento-xml"
      readonly inicio: number
      readonly fin: number
      readonly version: {
        readonly idNorma: string
        readonly fechaPublicacion: string
        readonly fechaVigencia: string
      }
      readonly vigenteEn: string
    }

export const ubicacionDePasajeLegal = (
  idPasaje: string
): UbicacionDePasaje | null => {
  const pasaje = MANIFIESTO.pasajes[idPasaje]
  const facsimil =
    pasaje === undefined ? undefined : MANIFIESTO.facsimiles[pasaje.facsimil]
  if (pasaje === undefined || facsimil === undefined) return null
  const l = pasaje.localizador
  if (facsimil.tipo === "recorte-pdf" && l.tipo === "pdf") {
    return {
      tipo: "recorte-pdf",
      pagina: l.pagina,
      paginaImpresa: l.paginaImpresa,
      encuadre: facsimil.encuadre,
      caja: l.caja,
    }
  }
  if (facsimil.tipo === "fragmento-xml" && l.tipo === "xml") {
    return {
      tipo: "fragmento-xml",
      inicio: l.inicio - facsimil.inicio,
      fin: l.fin - facsimil.inicio,
      version: l.version,
      vigenteEn: l.vigenteEn,
    }
  }
  return null
}

/**
 * Construye una referencia legal BOE estructurada para preceptos consolidados
 * que todavía no tienen pasaje sellado individual en `manifiesto.json`.
 */
export const referenciaBoeConsolidada = (entrada: {
  readonly idDocumentoBoe: string
  readonly bloque: string
  readonly precepto: string
  readonly tituloNorma: string
  readonly desde?: string
  readonly vigenteEn?: string | null
  readonly sha256Documento?: string | null
}): ReferenciaLegalBoe => ({
  idPasaje: null,
  idDocumentoBoe: entrada.idDocumentoBoe,
  precepto: entrada.precepto,
  tituloNorma: entrada.tituloNorma,
  urlOficial: `https://www.boe.es/buscar/act.php?id=${entrada.idDocumentoBoe}#${entrada.bloque}`,
  vigencia: {
    desde: entrada.desde ?? "2007-01-01",
    hasta: null,
    vigenteEn: entrada.vigenteEn ?? null,
  },
  sha256Documento: entrada.sha256Documento ?? null,
  literal: null,
  facsimil: null,
  ficha: null,
})

const normalizarTexto = (valor: string): string =>
  valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()

const normalizarCasilla = (valor: string): string =>
  valor
    .trim()
    .replace(/^\[|\]$/g, "")
    .replace(/^c/i, "")

const variantesCasilla = (valor: string): ReadonlyArray<string> => {
  const limpia = normalizarCasilla(valor)
  const sinCeros = limpia.replace(/^0+/, "") || "0"
  const cuatro = sinCeros.padStart(4, "0")
  return [...new Set([limpia, sinCeros, cuatro])]
}

const extraerNumeroArticulo = (valor: string): string | null => {
  const limpio = normalizarTexto(valor)
    .replace(/^art(?:iculo|\.)?\s*/i, "")
    .replace(/^a(?=\d)/i, "")
  const coincidencia = /^(\d+(?:\.\d+)*[a-z]?)/.exec(limpio)
  return coincidencia?.[1] ?? null
}

const coincideCasillaEnTexto = (
  texto: string,
  variantes: ReadonlyArray<string>
): boolean =>
  variantes.some((v) => {
    const escapada = v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    return new RegExp(`(?:^|[^0-9])${escapada}(?:[^0-9]|$)`).test(texto)
  })

const coincideArticuloEnPasaje = (
  idPasaje: string,
  ref: ReferenciaLegalBoe,
  consultaArticulo: string
): boolean => {
  const objetivo = extraerNumeroArticulo(consultaArticulo)
  const normalizado = normalizarTexto(consultaArticulo)
  const idNorm = normalizarTexto(idPasaje)
  const preceptoNorm = normalizarTexto(ref.precepto)
  const tituloNorm = normalizarTexto(ref.tituloNorma)

  if (objetivo === null) {
    return (
      idNorm.includes(normalizado) ||
      preceptoNorm.includes(normalizado) ||
      tituloNorm.includes(normalizado)
    )
  }

  const numeroBase = objetivo.split(".")[0]!
  const escapadoObj = objetivo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  const escapadoBase = numeroBase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

  return (
    new RegExp(`\\.a${escapadoObj}(?:\\.|$|[a-z])`).test(idNorm) ||
    new RegExp(`\\.a${escapadoBase}(?:\\.|$)`).test(idNorm) ||
    new RegExp(`art(?:iculo|\\.)?\\s*${escapadoObj}(?:[^0-9]|$)`).test(
      preceptoNorm
    ) ||
    new RegExp(`art(?:iculo|\\.)?\\s*${escapadoBase}(?:[^0-9.]|$)`).test(
      preceptoNorm
    )
  )
}

/**
 * Consulta offline sobre `lib/procedencia/` por pasaje BOE, casilla del Modelo
 * 100, artículo o texto libre.
 */
export const consultarProcedenciaLegal = (
  consulta: ConsultaProcedenciaLegal
): ReadonlyArray<ResultadoConsultaLegal> => {
  const resultados: Array<ResultadoConsultaLegal> = []
  const pasajeQuery = consulta.pasaje?.trim()
  const casillaQuery = consulta.casilla?.trim()
  const articuloQuery = consulta.articulo?.trim()
  const textoQuery = consulta.texto?.trim()
  const ejercicio = consulta.ejercicio ?? 2025

  if (
    (pasajeQuery === undefined || pasajeQuery === "") &&
    (casillaQuery === undefined || casillaQuery === "") &&
    (articuloQuery === undefined || articuloQuery === "") &&
    (textoQuery === undefined || textoQuery === "")
  ) {
    return []
  }

  const variantes =
    casillaQuery !== undefined && casillaQuery !== ""
      ? variantesCasilla(casillaQuery)
      : []

  for (const [idPasaje, ref] of INDICE_PASAJES.entries()) {
    const motivos: Array<string> = []

    if (pasajeQuery !== undefined && pasajeQuery !== "") {
      if (
        idPasaje === pasajeQuery ||
        normalizarTexto(idPasaje).includes(normalizarTexto(pasajeQuery))
      ) {
        motivos.push(`pasaje:${idPasaje}`)
      } else {
        continue
      }
    }

    if (variantes.length > 0) {
      const coincide =
        variantes.some((v) =>
          idPasaje.toLowerCase().endsWith(`.c${v.toLowerCase()}`)
        ) ||
        coincideCasillaEnTexto(ref.precepto, variantes) ||
        (ref.literal !== null && coincideCasillaEnTexto(ref.literal, variantes))
      if (coincide) {
        motivos.push(`casilla:${normalizarCasilla(casillaQuery!)}`)
      } else {
        continue
      }
    }

    if (articuloQuery !== undefined && articuloQuery !== "") {
      if (coincideArticuloEnPasaje(idPasaje, ref, articuloQuery)) {
        motivos.push(`articulo:${articuloQuery}`)
      } else {
        continue
      }
    }

    if (textoQuery !== undefined && textoQuery !== "") {
      const q = normalizarTexto(textoQuery)
      const bloque = normalizarTexto(
        `${idPasaje} ${ref.idDocumentoBoe} ${ref.precepto} ${ref.tituloNorma} ${ref.literal ?? ""}`
      )
      if (bloque.includes(q)) {
        motivos.push(`texto:${textoQuery}`)
      } else {
        continue
      }
    }

    if (motivos.length > 0) {
      resultados.push({
        origen: "pasaje_sellado",
        coincidencia: motivos.join(", "),
        referencia: ref,
        pasosRelacionados: pasosDePasajeLegal(idPasaje),
        conceptoModelo100: null,
        casillaModelo100:
          casillaQuery !== undefined && casillaQuery !== ""
            ? normalizarCasilla(casillaQuery)
            : null,
      })
    }
  }

  // Correspondencia oficial del Modelo 100 cuando se consulta por casilla.
  if (variantes.length > 0) {
    const corr = correspondenciaAnualModelo100(ejercicio)
    for (const [concepto, numero] of Object.entries(corr.casillas)) {
      if (numero === undefined) continue
      if (
        variantes.some((v) => v === numero || v === numero.replace(/^0+/, ""))
      ) {
        const orden = corr.orden
        const idBoe = orden?.idBoe ?? `MODELO-100-${ejercicio}`
        const urlOficial =
          orden !== null
            ? `https://www.boe.es/buscar/doc.php?id=${orden.idBoe}`
            : "https://www.boe.es/"
        resultados.push({
          origen: "orden_modelo_100",
          coincidencia: `casilla:${numero} (${ejercicio})`,
          referencia: {
            idPasaje: null,
            idDocumentoBoe: idBoe,
            precepto: `Modelo 100 (${ejercicio}), casilla ${numero} · ${concepto}`,
            tituloNorma:
              orden?.orden ??
              corr.notaProvisional ??
              `Modelo 100 ejercicio ${ejercicio}`,
            urlOficial,
            vigencia: {
              desde: `${ejercicio}-01-01`,
              hasta: `${ejercicio}-12-31`,
              vigenteEn: `${ejercicio}-12-31`,
            },
            sha256Documento: corr.sha256PdfBoe,
            literal: null,
            facsimil: null,
            ficha: null,
          },
          pasosRelacionados: [],
          conceptoModelo100: concepto as ConceptoModelo100,
          casillaModelo100: numero,
        })
      }
    }
  }

  return resultados
}
