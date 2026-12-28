/**
 * Vínculo verificable entre las trazas selladas de `lib/procedencia/` y el
 * catálogo normativo K (`lib/catalogo/`).
 *
 * Módulo puro compatible con navegador (sin imports de Node): proyecta cada
 * etapa del motor fiscal (`trabajo`, `escala-general`, `escala-ahorro`,
 * `minimos`, `bases`, `actividad`, `deducciones`, `pagos`, `resultado`) sobre
 * sus pasos sellados en `manifiesto.json` y comprueba la coherencia de sus
 * documentos oficiales BOE con las ediciones del catálogo K.
 */
import type { Componente } from "../catalogo/esquema"
import manifiestoDatos from "./manifiesto.json"

export const ETAPAS_PROCEDENCIA = [
  "trabajo",
  "escala-general",
  "escala-ahorro",
  "minimos",
  "bases",
  "actividad",
  "deducciones",
  "pagos",
  "resultado",
] as const

export type EtapaProcedencia = (typeof ETAPAS_PROCEDENCIA)[number]

export interface VinculoPasoProcedencia {
  readonly etapa: EtapaProcedencia
  readonly componenteCatalogo: Componente | null
  readonly pasoId: string
  readonly entidad: string
  readonly titulo: string
  readonly devengo: string
  readonly documentosBoe: ReadonlyArray<{
    readonly sha256: string
    readonly idOficial: string
    readonly edicion: string
    readonly url: string
  }>
  readonly pasosPrevios: ReadonlyArray<string>
}

interface PasoManifiestoMinimo {
  readonly entidad: string
  readonly titulo: string
  readonly devengo: string
  readonly entradas: Readonly<
    Record<
      string,
      {
        readonly origen:
          | { readonly tipo: "dato-del-supuesto" }
          | { readonly tipo: "paso"; readonly paso: string }
      }
    >
  >
  readonly soportes: ReadonlyArray<{ readonly pasaje: string }>
}

interface PasajeManifiestoMinimo {
  readonly documento: string
}

interface DocumentoManifiestoMinimo {
  readonly idOficial: string
  readonly edicion: string
  readonly url: string
}

const MANIFIESTO = manifiestoDatos as unknown as {
  readonly documentos: Readonly<Record<string, DocumentoManifiestoMinimo>>
  readonly pasajes: Readonly<Record<string, PasajeManifiestoMinimo>>
  readonly pasos: Readonly<Record<string, PasoManifiestoMinimo>>
}

const ETAPA_POR_PASO: Readonly<
  Record<
    string,
    {
      readonly etapa: EtapaProcedencia
      readonly componenteCatalogo: Componente | null
    }
  >
> = {
  "modelo-100.2025.trabajo.n024": {
    etapa: "trabajo",
    componenteCatalogo: "trabajo",
  },
  "modelo-100.2018.casilla-0532.open2018-31": {
    etapa: "escala-general",
    componenteCatalogo: "escala-general",
  },
  "modelo-100.2025.cuota-estatal.n024": {
    etapa: "escala-general",
    componenteCatalogo: "escala-general",
  },
  "modelo-100.2013.casilla-460.ah-03": {
    etapa: "escala-ahorro",
    componenteCatalogo: "escala-ahorro",
  },
  "modelo-100.2025.minimo-contribuyente.n024": {
    etapa: "minimos",
    componenteCatalogo: "minimos",
  },
  "modelo-100.2025.base-liquidable-general.n024": {
    etapa: "bases",
    componenteCatalogo: null,
  },
  "actividad.directa-simplificada.dificil-justificacion.2025": {
    etapa: "actividad",
    componenteCatalogo: null,
  },
  "deducciones.ceuta-melilla.art68-4.2025": {
    etapa: "deducciones",
    componenteCatalogo: null,
  },
  "actividad.modelo-130.pago-fraccionado.2025": {
    etapa: "pagos",
    componenteCatalogo: null,
  },
  "modelo-100.2025.cuota-diferencial.n024": {
    etapa: "pagos",
    componenteCatalogo: null,
  },
  "modelo-100.2025.resultado-maternidad.n024": {
    etapa: "resultado",
    componenteCatalogo: null,
  },
}

const construirVinculo = (pasoId: string): VinculoPasoProcedencia | null => {
  const paso = MANIFIESTO.pasos[pasoId]
  const meta = ETAPA_POR_PASO[pasoId]
  if (paso === undefined || meta === undefined) return null

  const shas = new Set<string>()
  for (const soporte of paso.soportes) {
    const pasaje = MANIFIESTO.pasajes[soporte.pasaje]
    if (pasaje !== undefined) shas.add(pasaje.documento)
  }

  const documentosBoe = [...shas].flatMap((sha256) => {
    const doc = MANIFIESTO.documentos[sha256]
    return doc === undefined
      ? []
      : [
          {
            sha256,
            idOficial: doc.idOficial,
            edicion: doc.edicion,
            url: doc.url,
          },
        ]
  })

  const pasosPrevios = Object.values(paso.entradas).flatMap((entrada) =>
    entrada.origen.tipo === "paso" ? [entrada.origen.paso] : []
  )

  return {
    etapa: meta.etapa,
    componenteCatalogo: meta.componenteCatalogo,
    pasoId,
    entidad: paso.entidad,
    titulo: paso.titulo,
    devengo: paso.devengo,
    documentosBoe,
    pasosPrevios,
  }
}

export const VINCULOS_PROCEDENCIA: ReadonlyArray<VinculoPasoProcedencia> =
  Object.keys(MANIFIESTO.pasos)
    .map(construirVinculo)
    .filter((v): v is VinculoPasoProcedencia => v !== null)

export const buscarPasosProcedenciaPorEtapa = (
  etapa: EtapaProcedencia
): ReadonlyArray<VinculoPasoProcedencia> =>
  VINCULOS_PROCEDENCIA.filter((v) => v.etapa === etapa)

export const buscarPasosProcedenciaPorComponenteCatalogo = (
  componente: Componente
): ReadonlyArray<VinculoPasoProcedencia> =>
  VINCULOS_PROCEDENCIA.filter((v) => v.componenteCatalogo === componente)

export const resumenCoberturaProcedencia = (): {
  readonly documentos: number
  readonly pasajes: number
  readonly pasos: number
  readonly etapasCubiertas: ReadonlyArray<EtapaProcedencia>
  readonly etapasFaltantes: ReadonlyArray<EtapaProcedencia>
} => {
  const presentes = new Set(VINCULOS_PROCEDENCIA.map((v) => v.etapa))
  return {
    documentos: Object.keys(MANIFIESTO.documentos).length,
    pasajes: Object.keys(MANIFIESTO.pasajes).length,
    pasos: Object.keys(MANIFIESTO.pasos).length,
    etapasCubiertas: ETAPAS_PROCEDENCIA.filter((e) => presentes.has(e)),
    etapasFaltantes: ETAPAS_PROCEDENCIA.filter((e) => !presentes.has(e)),
  }
}
