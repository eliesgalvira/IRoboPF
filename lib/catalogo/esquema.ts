// Representación serializada del catálogo normativo (contrato Parnas v2,
// módulos Publicaciones y Normativa aplicable). La ingesta escribe este
// formato y el catálogo lo lee; ambos comparten estos esquemas.
import { Schema } from "effect"

export const VERSION_ESQUEMA_CATALOGO = 1

// Decimal no negativo en forma canónica: sin ceros a la izquierda ni ceros
// finales en la parte fraccionaria. «17707.2», nunca «17707.20» ni «1.7e4».
export const DecimalCanonico = Schema.String.pipe(
  Schema.check(Schema.isPattern(/^(?:0|[1-9]\d*)(?:\.\d*[1-9])?$/)),
  Schema.brand("DecimalCanonico")
)
export type DecimalCanonico = typeof DecimalCanonico.Type

export const FechaCivil = Schema.String.pipe(
  Schema.check(
    Schema.isPattern(/^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/)
  ),
  Schema.brand("FechaCivil")
)
export type FechaCivil = typeof FechaCivil.Type

export const Sha256 = Schema.String.pipe(
  Schema.check(Schema.isPattern(/^[0-9a-f]{64}$/)),
  Schema.brand("Sha256")
)
export type Sha256 = typeof Sha256.Type

export const EvidenciaId = Schema.String.pipe(Schema.brand("EvidenciaId"))
export type EvidenciaId = typeof EvidenciaId.Type

export const ReglaId = Schema.String.pipe(Schema.brand("ReglaId"))
export type ReglaId = typeof ReglaId.Type

export const AplicacionId = Schema.String.pipe(Schema.brand("AplicacionId"))
export type AplicacionId = typeof AplicacionId.Type

export const Ejercicio = Schema.Int.pipe(
  Schema.check(Schema.isBetween({ minimum: 2012, maximum: 2100 }))
)

// Residencia habitual real de una declaración. «Estado» es jurisdicción de
// reglas, nunca residencia.
export const residencias = [
  "andalucia",
  "aragon",
  "asturias",
  "illes-balears",
  "canarias",
  "cantabria",
  "castilla-la-mancha",
  "castilla-y-leon",
  "catalunya",
  "extremadura",
  "galicia",
  "madrid",
  "murcia",
  "la-rioja",
  "comunitat-valenciana",
  "ceuta",
  "melilla",
] as const
export const Residencia = Schema.Literals(residencias)
export type Residencia = typeof Residencia.Type

export const gravamenes = ["estatal", "autonomico"] as const
export const Gravamen = Schema.Literals(gravamenes)
export type Gravamen = typeof Gravamen.Type

export const componentes = [
  "escala-general",
  "escala-ahorro",
  "minimos",
  "trabajo",
] as const
export const Componente = Schema.Literals(componentes)
export type Componente = typeof Componente.Type

// Vocabulario y orden de la fuente (`orden_minimos` del mapa de tarifas).
export const conceptosMinimo = [
  "contribuyente.general",
  "contribuyente.adicional_mayor65",
  "contribuyente.adicional_mayor75",
  "descendientes.primero",
  "descendientes.segundo",
  "descendientes.tercero",
  "descendientes.cuarto_y_siguientes",
  "descendientes.adicional_menor3",
  "ascendientes.mayor65_o_discapacidad",
  "ascendientes.adicional_mayor75",
  "discapacidad.contribuyente.grado33",
  "discapacidad.contribuyente.grado65",
  "discapacidad.contribuyente.asistencia",
  "discapacidad.descendiente.grado33",
  "discapacidad.descendiente.grado65",
  "discapacidad.descendiente.asistencia",
  "discapacidad.ascendiente.grado33",
  "discapacidad.ascendiente.grado65",
  "discapacidad.ascendiente.asistencia",
] as const
export const ConceptoMinimo = Schema.Literals(conceptosMinimo)
export type ConceptoMinimo = typeof ConceptoMinimo.Type

// Magnitudes fiscales calculadas por la liquidación que deciden una rama. La
// fase («liquidable») forma parte del nombre: una base imponible no sirve.
export const magnitudes = [
  "base-liquidable-general",
  "suma-bases-liquidables-general-y-ahorro",
] as const
export const Magnitud = Schema.Literals(magnitudes)
export type Magnitud = typeof Magnitud.Type

// ---------------------------------------------------------------------------
// Publicaciones: edición conservada y evidencia localizada en sus bytes.

export const Edicion = Schema.Struct({
  documentoSha256: Sha256,
  autoridad: Schema.Literals([
    "BOE",
    "BOC",
    "DOGV",
    "AEAT",
    "Ministerio de Hacienda",
  ]),
  // Vocabulario del contrato. Un contraste (inventario anual de Hacienda)
  // corrobora una adjudicación; nunca aporta vigencia normativa.
  funcion: Schema.Literals([
    "publicacion-normativa",
    "consolidacion",
    "instruccion-campana",
    "contraste-independiente",
    "justificante-administrativo",
  ]),
  idOficial: Schema.String,
  soporte: Schema.Literals(["xml", "pdf", "html"]),
  url: Schema.String,
})
export type Edicion = typeof Edicion.Type

// Bloque de la API de legislación consolidada del BOE (artículo, disposición
// o anexo) o cita equivalente de una norma autonómica, con la redacción y la
// tabla, fila o párrafo dentro del bloque.
export const LocalizadorBloque = Schema.TaggedStruct("Bloque", {
  norma: Schema.String,
  bloque: Schema.String,
  redaccion: Schema.NullOr(Schema.String),
  fechaVigencia: Schema.NullOr(FechaCivil),
  tabla: Schema.NullOr(Schema.Int),
  fila: Schema.NullOr(Schema.Int),
  parrafo: Schema.NullOr(Schema.String),
})

// Índice de página del PDF, contado desde 1 como en cualquier visor.
export const PaginaPdf = Schema.Int.pipe(
  Schema.check(Schema.isGreaterThanOrEqualTo(1))
)
export type PaginaPdf = typeof PaginaPdf.Type

export const LocalizadorPagina = Schema.TaggedStruct("Pagina", {
  norma: Schema.String,
  paginaImpresa: Schema.Int,
  paginaPdf: PaginaPdf,
})

export const LocalizadorMetadato = Schema.TaggedStruct("Metadato", {
  norma: Schema.String,
  elemento: Schema.String,
})

export const LocalizadorDocumento = Schema.TaggedStruct("Documento", {
  seccion: Schema.String,
})

export const Localizador = Schema.Union([
  LocalizadorBloque,
  LocalizadorPagina,
  LocalizadorMetadato,
  LocalizadorDocumento,
])
export type Localizador = typeof Localizador.Type

// Región rectangular de una página de PDF, en puntos del espacio de usuario
// con origen en la esquina superior izquierda de la página.
export const RegionPdf = Schema.Struct({
  x: DecimalCanonico,
  y: DecimalCanonico,
  ancho: DecimalCanonico,
  alto: DecimalCanonico,
})
export type RegionPdf = typeof RegionPdf.Type

// Recorte reproducible: la región de la página y el SHA-256 del recorte
// extraído de ella, que CI vuelve a calcular desde la edición en custodia.
export const Recorte = Schema.Struct({
  region: RegionPdf,
  sha256: Sha256,
})
export type Recorte = typeof Recorte.Type

// Facsímil: pasaje de la edición auténtica (PDF) donde se comprueba el literal.
// Solo es «verificado» con edición, página, región y huella del recorte; sin
// cualquiera de ellas queda «pendiente» (página declarada, recorte sin
// verificar) o «incompleto» (falta la edición o la página) con su motivo.
// `null` en la evidencia significa que aún no se ha declarado. La corrección
// fiscal del literal no depende de este estado.
export const FacsimilVerificado = Schema.Struct({
  estado: Schema.Literal("verificado"),
  documentoSha256: Sha256,
  localizador: LocalizadorPagina,
  recorte: Recorte,
})
export const FacsimilSinVerificar = Schema.Struct({
  estado: Schema.Literals(["pendiente", "incompleto"]),
  documentoSha256: Schema.NullOr(Sha256),
  localizador: Schema.NullOr(LocalizadorPagina),
  motivo: Schema.String,
})
export const Facsimil = Schema.Union([FacsimilVerificado, FacsimilSinVerificar])
export type Facsimil = typeof Facsimil.Type

export const Evidencia = Schema.Struct({
  id: EvidenciaId,
  documentoSha256: Sha256,
  localizador: Localizador,
  literal: Schema.NullOr(Schema.String),
  propiedad: Schema.Literals([
    "lectura-literal",
    "pertenencia-celda",
    "alcance-adjudicado",
  ]),
  facsimil: Schema.NullOr(Facsimil),
})
export type Evidencia = typeof Evidencia.Type

// ---------------------------------------------------------------------------
// Normativa aplicable: reglas (qué dice el texto) y aplicaciones (a qué
// gravamen, residencia, ejercicio y supuesto se adjudica cada regla).

export const AnclajePublicado = Schema.TaggedStruct("Publicado", {
  valor: DecimalCanonico,
  literal: Schema.NullOr(Schema.String),
})
export const AnclajeDerivado = Schema.TaggedStruct("Derivado", {
  valor: DecimalCanonico,
  operacion: Schema.Literal("integracion-de-marginales"),
})
export const AnclajeIndeterminado = Schema.TaggedStruct("Indeterminado", {
  literal: Schema.String,
  motivo: Schema.String,
})
export const Anclaje = Schema.Union([
  AnclajePublicado,
  AnclajeDerivado,
  AnclajeIndeterminado,
])
export type Anclaje = typeof Anclaje.Type

export const Extremo = Schema.Struct({
  valor: DecimalCanonico,
  incluido: Schema.Boolean,
})
export type Extremo = typeof Extremo.Type

// Cuota del segmento = anclaje + (base − referencia) × tipo / 100.
export const Segmento = Schema.Struct({
  desde: Extremo,
  hasta: Schema.NullOr(Extremo),
  referencia: DecimalCanonico,
  tipo: DecimalCanonico,
  anclaje: Anclaje,
  evidencia: EvidenciaId,
})
export type Segmento = typeof Segmento.Type

export const ReglaEscala = Schema.TaggedStruct("Escala", {
  id: ReglaId,
  evidencias: Schema.Array(EvidenciaId),
  segmentos: Schema.NonEmptyArray(Segmento),
})
export type ReglaEscala = typeof ReglaEscala.Type

export const CuantiasMinimos = Schema.Record(ConceptoMinimo, DecimalCanonico)
export type CuantiasMinimos = typeof CuantiasMinimos.Type

export const ReglaMinimos = Schema.TaggedStruct("Minimos", {
  id: ReglaId,
  evidencias: Schema.Array(EvidenciaId),
  cuantias: CuantiasMinimos,
  // Mínimo general del contribuyente que ha cumplido 65 años cuando la norma
  // lo incrementa por edad (Illes Balears desde 2015: 6.105 € frente a 5.550 €).
  // Sustituye a «contribuyente.general» solo con esa edad; el adicional por
  // edad sigue en su concepto. `null` si el general no cambia con la edad.
  generalMayor65: Schema.NullOr(DecimalCanonico),
  // «Sustituye componente de»: conceptos que esta regla reemplaza en otra.
  sustituye: Schema.NullOr(
    Schema.Struct({
      regla: ReglaId,
      conceptos: Schema.NonEmptyArray(ConceptoMinimo),
    })
  ),
})
export type ReglaMinimos = typeof ReglaMinimos.Type

export const TramoTrabajoCatalogo = Schema.Struct({
  desde: DecimalCanonico,
  cuantia: DecimalCanonico,
  factor: DecimalCanonico,
})
export type TramoTrabajoCatalogo = typeof TramoTrabajoCatalogo.Type

export const ReduccionPorTramosCatalogo = Schema.Struct({
  limiteExcluyente: DecimalCanonico,
  maxima: DecimalCanonico,
  umbralOtrasRentas: DecimalCanonico,
  tramos: Schema.NonEmptyArray(TramoTrabajoCatalogo),
})
export type ReduccionPorTramosCatalogo = typeof ReduccionPorTramosCatalogo.Type

export const ReduccionTrabajoCatalogo = Schema.Union([
  Schema.TaggedStruct("Ley39De2010", {
    umbralInferior: DecimalCanonico,
    umbralSuperior: DecimalCanonico,
    maxima: DecimalCanonico,
    factor: DecimalCanonico,
    minima: DecimalCanonico,
    umbralOtrasRentas: DecimalCanonico,
    discapacidad: DecimalCanonico,
    discapacidadConAyudaO65: DecimalCanonico,
  }),
  Schema.TaggedStruct("PorTramos", {
    limiteExcluyente: DecimalCanonico,
    maxima: DecimalCanonico,
    umbralOtrasRentas: DecimalCanonico,
    tramos: Schema.NonEmptyArray(TramoTrabajoCatalogo),
  }),
  Schema.TaggedStruct("Transitoria2018", {
    anterior: ReduccionPorTramosCatalogo,
    posterior: ReduccionPorTramosCatalogo,
    entradaEnVigor: FechaCivil,
  }),
])
export type ReduccionTrabajoCatalogo = typeof ReduccionTrabajoCatalogo.Type

export const GastosTrabajoCatalogo = Schema.Struct({
  limiteColegioProfesional: DecimalCanonico,
  limiteDefensaJuridica: DecimalCanonico,
  otrosGastos: Schema.NullOr(
    Schema.Struct({
      general: DecimalCanonico,
      movilidadGeografica: DecimalCanonico,
      discapacidad: DecimalCanonico,
      discapacidadConAyudaO65: DecimalCanonico,
    })
  ),
})
export type GastosTrabajoCatalogo = typeof GastosTrabajoCatalogo.Type

export const ReglaTrabajo = Schema.TaggedStruct("Trabajo", {
  id: ReglaId,
  evidencias: Schema.Array(EvidenciaId),
  gastos: GastosTrabajoCatalogo,
  reduccion: ReduccionTrabajoCatalogo,
  movilidadTransitoria2015: Schema.Boolean,
})
export type ReglaTrabajo = typeof ReglaTrabajo.Type

export const Regla = Schema.Union([ReglaEscala, ReglaMinimos, ReglaTrabajo])
export type Regla = typeof Regla.Type

export const Condicion = Schema.Union([
  Schema.TaggedStruct("DevengoAntesDe", { fecha: FechaCivil }),
  Schema.TaggedStruct("DevengoDesde", { fecha: FechaCivil }),
  Schema.TaggedStruct("MagnitudHasta", {
    magnitud: Magnitud,
    limite: DecimalCanonico,
  }),
  Schema.TaggedStruct("MagnitudSuperiorA", {
    magnitud: Magnitud,
    limite: DecimalCanonico,
  }),
])
export type Condicion = typeof Condicion.Type

export const Adjudicacion = Schema.Struct({
  estado: Schema.Literals(["aprobada", "pendiente", "controvertida"]),
  autor: Schema.String,
  fecha: FechaCivil,
  fundamento: Schema.String,
})
export type Adjudicacion = typeof Adjudicacion.Type

export const Aplicacion = Schema.Struct({
  id: AplicacionId,
  regla: ReglaId,
  componente: Componente,
  gravamen: Gravamen,
  // «base» ocupa la función del componente; «adicion» añade una contribución
  // con identidad propia (complemento de la DA 35.ª en 2012–2014).
  funcion: Schema.Literals(["base", "adicion"]),
  residencias: Schema.NonEmptyArray(Residencia),
  ejercicios: Schema.NonEmptyArray(Ejercicio),
  // Conjunción. Un conjunto: el orden no decide nada.
  condiciones: Schema.Array(Condicion),
  evidencias: Schema.Array(EvidenciaId),
  adjudicacion: Adjudicacion,
})
export type Aplicacion = typeof Aplicacion.Type

export const CatalogoSerializado = Schema.Struct({
  esquema: Schema.Literal(VERSION_ESQUEMA_CATALOGO),
  titulo: Schema.String,
  // Corte documental: toda edición se capturó en esa fecha o antes.
  corte: FechaCivil,
  origen: Schema.Struct({
    archivo: Schema.String,
    sha256: Sha256,
    custodia: Schema.Struct({ manifiesto: Schema.String, sha256: Sha256 }),
  }),
  ediciones: Schema.Array(Edicion),
  evidencias: Schema.Array(Evidencia),
  reglas: Schema.Array(Regla),
  aplicaciones: Schema.Array(Aplicacion),
})
export type CatalogoSerializado = typeof CatalogoSerializado.Type
