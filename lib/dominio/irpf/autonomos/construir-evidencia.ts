import type {
  EdicionBoe,
  EvidenciaBoe,
  EvidenciaId,
  FechaCivil,
  FundamentoPendiente,
} from "./evidencia"
import type { Lectura } from "./parametro"

export const idEvidencia = (valor: string) => valor as EvidenciaId

// Evidencia en un bloque de la API de legislación consolidada.
export const enBloqueConsolidado = ({
  id,
  cita,
  edicion,
  bloque,
  redaccion,
  fechaVigencia,
  literal,
  tabla = null,
  fila = null,
}: {
  readonly id: string
  readonly cita: string
  readonly edicion: EdicionBoe
  readonly bloque: string
  readonly redaccion: string
  readonly fechaVigencia: string
  readonly literal: string
  readonly tabla?: number | null
  readonly fila?: number | null
}): EvidenciaBoe => ({
  id: idEvidencia(id),
  estado: "verificado_boe",
  cita,
  documentoSha256: edicion.documentoSha256,
  localizador: {
    _tag: "Bloque",
    norma: edicion.idOficial,
    bloque,
    redaccion,
    fechaVigencia: fechaVigencia as FechaCivil,
    tabla,
    fila,
    parrafo: null,
  },
  literal,
  propiedad: "lectura-literal",
  facsimil: null,
})

// Evidencia en un artículo o disposición del XML del diario oficial.
export const enPublicacion = ({
  id,
  cita,
  edicion,
  encabezado,
  literal,
  tabla = null,
  fila = null,
}: {
  readonly id: string
  readonly cita: string
  readonly edicion: EdicionBoe
  readonly encabezado: string
  readonly literal: string
  readonly tabla?: number | null
  readonly fila?: number | null
}): EvidenciaBoe => ({
  id: idEvidencia(id),
  estado: "verificado_boe",
  cita,
  documentoSha256: edicion.documentoSha256,
  localizador: {
    _tag: "Bloque",
    norma: edicion.idOficial,
    bloque: encabezado,
    redaccion: edicion.idOficial,
    fechaVigencia: null,
    tabla,
    fila,
    parrafo: null,
  },
  literal,
  propiedad: "lectura-literal",
  facsimil: null,
})

export const pendiente = ({
  id,
  cita,
  motivo,
}: {
  readonly id: string
  readonly cita: string
  readonly motivo: string
}): FundamentoPendiente => ({
  id: idEvidencia(id),
  estado: "pendiente_verificacion",
  cita,
  motivo,
})

export const leer = (
  evidencia: EvidenciaBoe,
  cifra: string,
  celda: number | null = null
): Lectura => ({ evidencia: evidencia.id, cifra, celda })
