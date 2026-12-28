import { Result } from "effect"

import {
  aDecimal,
  desdeDecimal,
  evaluar,
  analizarExpresion,
  type Racional,
} from "./aritmetica"
import {
  type Cuantizacion,
  type DocumentoOficial,
  type Herramientas,
  type LocalizadorPdf,
  type LocalizadorXml,
  rutaDeFacsimil,
} from "./contrato"
import { pasajesDelPaso } from "./manifiesto"
import type { Sha256 } from "./sha256"
import type { Informe, Verificacion } from "./verificador"

// Ficha documental de un paso: todo lo que una vista necesita para pintar, al
// pulsar el paso, la página entera de documentación oficial que lo sostiene.
// Es una proyección del manifiesto y del informe de verificación; no añade
// ningún dato propio. Los campos «verificacion» son el resultado de la
// ejecución que la generó; el resto es contenido estático con huella.

export interface FacsimilEnFicha {
  readonly tipo: "recorte-pdf" | "fragmento-xml"
  // Relativo a lib/procedencia; el nombre es la huella.
  readonly fichero: string
  readonly sha256: Sha256
  readonly verificacion: Verificacion
  // Recorte PDF: tamaño en píxeles y rectángulo del pasaje dentro de la imagen.
  readonly pixeles?: { readonly ancho: number; readonly alto: number }
  readonly resaltado?:
    | {
        readonly x: number
        readonly y: number
        readonly ancho: number
        readonly alto: number
      }
    | { readonly inicio: number; readonly fin: number }
}

export interface PasajeEnFicha {
  readonly id: string
  readonly literal: string
  readonly localizador: LocalizadorPdf | LocalizadorXml
  // Enlace a la sede oficial; en un PDF, a la página (RFC 3778).
  readonly enlace: string
  readonly documento: Sha256
  readonly facsimil: FacsimilEnFicha
  readonly verificacion: Verificacion
}

export interface DocumentoEnFicha extends DocumentoOficial {
  readonly sha256: Sha256
  readonly verificacion: Verificacion
}

export interface FichaDocumental {
  readonly version: 1
  readonly ruta: string
  readonly huella: Sha256
  readonly paso: string
  readonly entidad: string
  readonly titulo: string
  readonly supuesto: { readonly id: string; readonly descripcion: string }
  readonly devengo: string
  readonly verificacion: {
    readonly modo: Informe["modo"]
    readonly resultado: Verificacion
    readonly herramientas: Herramientas
  }
  readonly entradas: ReadonlyArray<{
    readonly id: string
    readonly etiqueta: string
    readonly valor: string
    readonly unidad: "EUR"
    readonly origen:
      | { readonly tipo: "dato-del-supuesto"; readonly nota: string }
      | {
          readonly tipo: "paso"
          readonly paso: string
          readonly salida: "exacto" | "cuantizado"
          readonly ruta: string | null
        }
  }>
  readonly operacion: ReadonlyArray<{
    readonly id: string
    readonly descripcion: string
    readonly expresion: string
    readonly resultado: string
    readonly constantes: ReadonlyArray<{
      readonly valor: string
      readonly literal: string
      readonly pasaje: string
    }>
  }>
  readonly salida: {
    readonly exacto: string
    readonly unidad: "EUR"
    readonly cuantizacion: Cuantizacion
    // Condiciones de las que depende el resultado y que ningún documento
    // oficial acredita (datos del supuesto).
    readonly condicionadoA: ReadonlyArray<string>
  }
  readonly soportes: ReadonlyArray<{
    readonly rol: string
    readonly nota: string
    readonly pasaje: string
  }>
  readonly pasajes: ReadonlyArray<PasajeEnFicha>
  readonly documentos: ReadonlyArray<DocumentoEnFicha>
}

// Ruta estable y autoverificable: la entidad legible y la huella Merkle del
// paso, que ya incluye la de cada documento oficial que lo sostiene.
export const rutaFicha = (entidad: string, huella: Sha256) =>
  `/procedencia/${entidad}/${huella}`

export const construirFicha = (
  informe: Informe,
  idPaso: string
): Result.Result<FichaDocumental, string> => {
  const manifiesto = informe.manifiesto
  if (manifiesto === null || informe.hallazgos.length > 0) {
    return Result.fail(
      "la verificación tiene hallazgos: no se construye ninguna ficha"
    )
  }
  const paso = manifiesto.pasos[idPaso]
  const huella = informe.huellas[idPaso]
  if (paso === undefined || huella === undefined) {
    return Result.fail(`no existe el paso ${idPaso}`)
  }
  const valores = new Map<string, Racional>(
    Object.entries(paso.entradas).map(([id, e]) => [id, desdeDecimal(e.valor)])
  )
  let exacto: Racional | undefined
  for (const linea of paso.operacion) {
    const valor = Result.flatMap(analizarExpresion(linea.expresion), (t) =>
      evaluar(t, valores)
    )
    if (Result.isFailure(valor)) return Result.fail(valor.failure)
    valores.set(linea.id, valor.success)
    exacto = valor.success
  }
  const decimalExacto =
    exacto === undefined ? Result.fail("paso sin operación") : aDecimal(exacto)
  if (Result.isFailure(decimalExacto)) return Result.fail(decimalExacto.failure)

  const idsPasajes = [...pasajesDelPaso(paso)].sort()
  const pasajes = idsPasajes.map((id): PasajeEnFicha => {
    const pasaje = manifiesto.pasajes[id]!
    const documento = manifiesto.documentos[pasaje.documento]!
    const facsimil = manifiesto.facsimiles[pasaje.facsimil]!
    const l = pasaje.localizador
    const comun = {
      tipo: facsimil.tipo,
      fichero: rutaDeFacsimil(facsimil),
      sha256: facsimil.sha256,
      verificacion: informe.facsimiles[pasaje.facsimil] ?? "incompleto",
    } as const
    const enFicha: FacsimilEnFicha =
      facsimil.tipo === "recorte-pdf" && l.tipo === "pdf"
        ? {
            ...comun,
            pixeles: {
              ancho:
                (facsimil.encuadre.x1 - facsimil.encuadre.x0) * facsimil.escala,
              alto:
                (facsimil.encuadre.y1 - facsimil.encuadre.y0) * facsimil.escala,
            },
            resaltado: {
              x: (l.caja.x0 - facsimil.encuadre.x0) * facsimil.escala,
              y: (l.caja.y0 - facsimil.encuadre.y0) * facsimil.escala,
              ancho: (l.caja.x1 - l.caja.x0) * facsimil.escala,
              alto: (l.caja.y1 - l.caja.y0) * facsimil.escala,
            },
          }
        : facsimil.tipo === "fragmento-xml" && l.tipo === "xml"
          ? {
              ...comun,
              resaltado: {
                inicio: l.inicio - facsimil.inicio,
                fin: l.fin - facsimil.inicio,
              },
            }
          : comun
    return {
      id,
      literal: pasaje.literal,
      localizador: l,
      enlace:
        l.tipo === "pdf" ? `${documento.url}#page=${l.pagina}` : documento.url,
      documento: pasaje.documento,
      facsimil: enFicha,
      verificacion: informe.pasajes[id] ?? "incompleto",
    }
  })
  const documentos = [...new Set(pasajes.map((p) => p.documento))].sort().map(
    (sha): DocumentoEnFicha => ({
      sha256: sha,
      ...manifiesto.documentos[sha]!,
      verificacion: informe.documentos[sha] ?? "incompleto",
    })
  )
  const entradas = Object.entries(paso.entradas).map(([id, e]) => ({
    id,
    etiqueta: e.etiqueta,
    valor: e.valor,
    unidad: e.unidad,
    origen:
      e.origen.tipo === "paso"
        ? {
            tipo: "paso" as const,
            paso: e.origen.paso,
            salida: e.origen.salida,
            ruta: (() => {
              const previo = manifiesto.pasos[e.origen.paso]
              const huellaPrevia = informe.huellas[e.origen.paso]
              return previo === undefined || huellaPrevia === undefined
                ? null
                : rutaFicha(previo.entidad, huellaPrevia)
            })(),
          }
        : e.origen,
  }))
  return Result.succeed({
    version: 1,
    ruta: rutaFicha(paso.entidad, huella),
    huella,
    paso: idPaso,
    entidad: paso.entidad,
    titulo: paso.titulo,
    supuesto: paso.supuesto,
    devengo: paso.devengo,
    verificacion: {
      modo: informe.modo,
      resultado: informe.pasos[idPaso] ?? "incompleto",
      herramientas: manifiesto.herramientas,
    },
    entradas,
    operacion: paso.operacion.map((l) => ({
      id: l.id,
      descripcion: l.descripcion,
      expresion: l.expresion,
      resultado: l.resultado,
      constantes: l.constantes.map((c) => ({
        valor: c.valor,
        literal: c.literal,
        pasaje: c.pasaje,
      })),
    })),
    salida: {
      exacto: decimalExacto.success,
      unidad: "EUR",
      cuantizacion: paso.cuantizacion,
      condicionadoA: entradas.flatMap((e) =>
        e.origen.tipo === "dato-del-supuesto"
          ? [`${e.id} = ${e.valor} (${e.origen.nota})`]
          : []
      ),
    },
    soportes: paso.soportes.map((s) => ({
      rol: s.rol,
      nota: s.nota,
      pasaje: s.pasaje,
    })),
    pasajes,
    documentos,
  })
}

// Serialización de la ficha que se sella en lib/procedencia/fichas: JSON con
// sangría de dos espacios y salto final, en el orden en que se construye.
export const serializarFicha = (ficha: FichaDocumental) =>
  `${JSON.stringify(ficha, null, 2)}\n`

export const rutaDeFicha = (idPaso: string) => `fichas/${idPaso}.json`
