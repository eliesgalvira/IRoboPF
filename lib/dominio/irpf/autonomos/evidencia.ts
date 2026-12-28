// Procedencia documental de los parámetros de actividades económicas y RETA.
//
// Los nombres de campo siguen el contrato C1 del catálogo normativo
// (`Edicion`, `Evidencia`, `LocalizadorBloque`) para que la integración sea
// un cambio de import y no una traducción. Lo propio de este módulo es el
// estado de verificación y la lectura de cada cifra dentro de su literal.
import { Schema } from "effect"

export const Sha256 = Schema.String.pipe(
  Schema.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
  Schema.brand("Sha256")
)
export type Sha256 = typeof Sha256.Type

export const FechaCivil = Schema.String.pipe(
  Schema.check(
    Schema.isPattern(/^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/)
  ),
  Schema.brand("FechaCivil")
)
export type FechaCivil = typeof FechaCivil.Type

export const EvidenciaId = Schema.String.pipe(
  Schema.check(Schema.isPattern(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/)),
  Schema.brand("EvidenciaId")
)
export type EvidenciaId = typeof EvidenciaId.Type

// «verificado_boe»: el literal se ha encontrado, tras normalizar espacios,
// en el bloque y la redacción citados del XML del BOE cuya huella es
// `documentoSha256`. «pendiente_verificacion»: la regla se aplica, pero aún
// no hay un literal del BOE localizado que la respalde.
export const EstadoVerificacion = Schema.Literals([
  "verificado_boe",
  "pendiente_verificacion",
])
export type EstadoVerificacion = typeof EstadoVerificacion.Type

// Edición conservada (C1 `Edicion`, restringida al BOE en XML).
// «consolidacion»: API de legislación consolidada, con bloques y redacciones.
// «publicacion-normativa»: XML del diario oficial, sin bloques.
export const EdicionBoe = Schema.Struct({
  documentoSha256: Sha256,
  autoridad: Schema.Literal("BOE"),
  funcion: Schema.Literals(["consolidacion", "publicacion-normativa"]),
  idOficial: Schema.String,
  titulo: Schema.String,
  soporte: Schema.Literal("xml"),
  url: Schema.String,
  capturada: FechaCivil,
})
export type EdicionBoe = typeof EdicionBoe.Type

// C1 `LocalizadorBloque`. En una consolidación, `bloque` es el id del bloque
// de la API («a30», «da-12») y `redaccion`/`fechaVigencia` identifican la
// versión. En una publicación del diario, `bloque` es el comienzo literal del
// encabezado del artículo, disposición o anexo («Artículo 16.», «ANEXO II») y,
// en un anexo, la ruta de sus apartados (`SEPARADOR_ENCABEZADOS`); la
// redacción es la propia publicación. `tabla` y `fila` cuentan desde 1 dentro del bloque.
export const LocalizadorBloque = Schema.TaggedStruct("Bloque", {
  norma: Schema.String,
  bloque: Schema.String,
  redaccion: Schema.NullOr(Schema.String),
  fechaVigencia: Schema.NullOr(FechaCivil),
  tabla: Schema.NullOr(Schema.Int),
  fila: Schema.NullOr(Schema.Int),
  parrafo: Schema.NullOr(Schema.String),
})
export type LocalizadorBloque = typeof LocalizadorBloque.Type

// Evidencia verificada (C1 `Evidencia` con `propiedad: lectura-literal`).
// En una fila de tabla, `literal` son sus celdas unidas por « | ».
export const EvidenciaBoe = Schema.Struct({
  id: EvidenciaId,
  estado: Schema.Literal("verificado_boe"),
  cita: Schema.String,
  documentoSha256: Sha256,
  localizador: LocalizadorBloque,
  literal: Schema.String,
  propiedad: Schema.Literal("lectura-literal"),
  facsimil: Schema.Null,
})
export type EvidenciaBoe = typeof EvidenciaBoe.Type

// Fundamento sin literal localizado. Nunca aporta cifras: solo respalda
// reglas de método (redondeo, imputación) que el cálculo declara pendientes.
export const FundamentoPendiente = Schema.Struct({
  id: EvidenciaId,
  estado: Schema.Literal("pendiente_verificacion"),
  cita: Schema.String,
  motivo: Schema.String,
})
export type FundamentoPendiente = typeof FundamentoPendiente.Type

export const Fundamento = Schema.Union([EvidenciaBoe, FundamentoPendiente])
export type Fundamento = typeof Fundamento.Type

export const SEPARADOR_CELDAS = " | "

// En una publicación del diario, separa los niveles del encabezado: el
// artículo, la disposición o el anexo y, dentro de un anexo, sus apartados o
// tablas.
export const SEPARADOR_ENCABEZADOS = " › "

// Dentro de un nivel, «A … B» delimita la sección desde el encabezado A hasta
// el primer elemento siguiente que empieza por B, cuando el texto no tiene
// otra marca que la cierre.
export const SEPARADOR_FIN_SECCION = " … "
