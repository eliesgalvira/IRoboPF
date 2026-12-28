import { Schema } from "effect"

// Hechos que recibe el módulo. Los requisitos de hecho (fechas de compra,
// certificados, entidades) los declara quien llama; el módulo decide qué
// redacción rige, cuantifica y explica. Todos los importes van en céntimos.

export const Centimos = Schema.Int.pipe(
  Schema.check(Schema.isGreaterThanOrEqualTo(0))
)

export const FechaCivil = Schema.String.pipe(
  Schema.check(
    Schema.isPattern(/^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/)
  )
)

/** Porcentaje decimal canónico: «7.5», «9», nunca «7,50». */
export const Porcentaje = Schema.String.pipe(
  Schema.check(Schema.isPattern(/^(?:0|[1-9]\d*)(?:\.\d*[1-9])?$/))
)

export const Ejercicio = Schema.Int.pipe(
  Schema.check(Schema.isBetween({ minimum: 2012, maximum: 2026 }))
)

/** Estado de unas obras respecto del plazo de la DT 18.ª.1.b) y c). */
export const TerminacionObras = Schema.Literals([
  "antes-de-2017",
  "en-curso",
  "posterior",
])

export const InversionVivienda = Schema.Union([
  Schema.TaggedStruct("AdquisicionOConstruccion", {
    cantidadesCentimos: Centimos,
    /** Adquirida, o con cantidades pagadas para construirla, antes de 2013. */
    anteriorA2013: Schema.Boolean,
  }),
  Schema.TaggedStruct("RehabilitacionOAmpliacion", {
    cantidadesCentimos: Centimos,
    /** Con cantidades satisfechas antes de 2013. */
    anteriorA2013: Schema.Boolean,
    terminacion: TerminacionObras,
  }),
  Schema.TaggedStruct("AdecuacionDiscapacidad", {
    cantidadesCentimos: Centimos,
    anteriorA2013: Schema.Boolean,
    terminacion: TerminacionObras,
  }),
  Schema.TaggedStruct("CuentaVivienda", { cantidadesCentimos: Centimos }),
])
export type InversionVivienda = typeof InversionVivienda.Type

export const TramoAutonomicoVivienda = Schema.Union([
  /** Art. 78.2 LIRPF: 7,5 % general y 10 % adecuación. */
  Schema.TaggedStruct("Supletorio", {}),
  /** Porcentajes aprobados por la Comunidad (DT 18.ª.2, Ley 22/2009). */
  Schema.TaggedStruct("AprobadoPorComunidad", {
    porcentajeGeneral: Porcentaje,
    porcentajeAdecuacion: Porcentaje,
    fuente: Schema.String,
  }),
])
export type TramoAutonomicoVivienda = typeof TramoAutonomicoVivienda.Type

/**
 * Requisito del párrafo final de la DT 18.ª.1: haber practicado la deducción
 * por la vivienda antes de 2013, salvo que hubiera resultado de aplicación el
 * art. 68.1.2.º en su redacción a 31-12-2012. Solo se exige desde 2013.
 */
export const DeduccionPreviaA2013 = Schema.Union([
  /** Se practicó la deducción por esta vivienda en un ejercicio anterior a 2013. */
  Schema.TaggedStruct("Practicada", {}),
  /**
   * No se practicó porque regía el art. 68.1.2.º a 31-12-2012: lo invertido en
   * la nueva vivienda no superaba lo deducido por las anteriores o la ganancia
   * exenta por reinversión. Quien llama declara como cantidades solo las que ya
   * superan ese umbral.
   */
  Schema.TaggedStruct("ExcepcionArticulo68_1_2", {
    supuesto: Schema.Literals([
      "inversion-en-viviendas-anteriores",
      "ganancia-exenta-por-reinversion",
    ]),
  }),
  /**
   * No se practicó por no estar obligado a declarar o, estándolo, por no tener
   * cuota íntegra en ningún ejercicio anterior a 2013 (TEAC, 22-4-2024,
   * RG 00/00765/2023, unificación de criterio).
   */
  Schema.TaggedStruct("SinDeduccionConDerecho", {
    supuesto: Schema.Literals([
      "sin-obligacion-de-declarar",
      "sin-cuota-integra-antes-de-2013",
    ]),
  }),
  /** No se practicó y no concurre ninguna excepción. */
  Schema.TaggedStruct("NoPracticada", {}),
  /** No se practicó y se desconoce el motivo. */
  Schema.TaggedStruct("MotivoDesconocido", {}),
])
export type DeduccionPreviaA2013 = typeof DeduccionPreviaA2013.Type

export const ViviendaHabitual = Schema.Struct({
  inversiones: Schema.Array(InversionVivienda),
  deduccionPreviaA2013: DeduccionPreviaA2013,
  tramoAutonomico: TramoAutonomicoVivienda,
})
export type ViviendaHabitual = typeof ViviendaHabitual.Type

/**
 * Requisito del art. 68.6, párrafo final: durante al menos la mitad del
 * período, ni el contribuyente ni su unidad familiar son titulares de otra
 * vivienda a menos de 50 km, salvo resolución administrativa o judicial que
 * impida su uso como residencia.
 */
export const OtraViviendaArticulo686 = Schema.Union([
  /** Sin otra vivienda a menos de 50 km durante al menos la mitad del período. */
  Schema.TaggedStruct("SinOtraVivienda", {}),
  /**
   * Con otra vivienda a menos de 50 km cuyo uso como residencia impide una
   * resolución durante el tiempo que haría fallar el requisito.
   */
  Schema.TaggedStruct("UsoImpedidoPorResolucion", {
    resolucion: Schema.Literals(["judicial", "administrativa"]),
  }),
  /** Con otra vivienda a menos de 50 km utilizable como residencia. */
  Schema.TaggedStruct("ConOtraVivienda", {}),
])
export type OtraViviendaArticulo686 = typeof OtraViviendaArticulo686.Type

export const RegimenAlquiler = Schema.Union([
  /** Art. 68.7 hasta 2014 y DT 15.ª desde 2015. */
  Schema.TaggedStruct("Articulo687", {
    contratoYPagosAntesDe2015: Schema.Boolean,
    derechoADeduccionAntesDe2015: Schema.Boolean,
  }),
  /** Art. 68.6 añadido por el RDL 29/2026. */
  Schema.TaggedStruct("Articulo686", {
    otraVivienda: OtraViviendaArticulo686,
  }),
])
export type RegimenAlquiler = typeof RegimenAlquiler.Type

export const AlquilerViviendaHabitual = Schema.Struct({
  cantidadesCentimos: Centimos,
  regimen: RegimenAlquiler,
})
export type AlquilerViviendaHabitual = typeof AlquilerViviendaHabitual.Type

/** Una fila por entidad beneficiaria de la Ley 49/2002. */
export const DonativoLey49 = Schema.Struct({
  entidad: Schema.String,
  importeCentimos: Centimos,
  /** Cumple la recurrencia del último párrafo del art. 19.1 Ley 49/2002. */
  plurianual: Schema.Boolean,
  /** Actividad prioritaria de mecenazgo declarada por la LPGE (art. 22). */
  actividadPrioritaria: Schema.Boolean,
})
export type DonativoLey49 = typeof DonativoLey49.Type

export const Donativos = Schema.Struct({
  ley49: Schema.Array(DonativoLey49),
  fundacionesNoLey49Centimos: Centimos,
  partidosPoliticosCentimos: Centimos,
})
export type Donativos = typeof Donativos.Type

export const SuscripcionEmpresa = Schema.Struct({
  fecha: FechaCivil,
  importeCentimos: Centimos,
})
export type SuscripcionEmpresa = typeof SuscripcionEmpresa.Type

export const ExcesoPendiente = Schema.Struct({
  ejercicioOrigen: Schema.Int,
  centimos: Centimos,
})
export type ExcesoPendiente = typeof ExcesoPendiente.Type

export const EficienciaEnergetica = Schema.Struct({
  /** DA 50.ª.1: cantidades imputables al ejercicio. */
  reduccionDemandaCentimos: Centimos,
  /** DA 50.ª.2. */
  mejoraConsumoCentimos: Centimos,
  /** DA 50.ª.3: edificio residencial, con arrastre de cuatro ejercicios. */
  rehabilitacionEdificio: Schema.Struct({
    cantidadesEjercicioCentimos: Centimos,
    excesosPendientes: Schema.Array(ExcesoPendiente),
    baseAcumuladaPreviaCentimos: Centimos,
  }),
})
export type EficienciaEnergetica = typeof EficienciaEnergetica.Type

/**
 * Vehículo de la DA 58.ª.1. El valor de adquisición incluye gastos y tributos
 * inherentes y descuenta las ayudas públicas recibidas o por recibir.
 */
export const VehiculoElectrico = Schema.Union([
  /** Letra a): se deduce en el ejercicio de la matriculación. */
  Schema.TaggedStruct("Matriculacion", {
    fechaAdquisicion: FechaCivil,
    fechaMatriculacion: FechaCivil,
    valorAdquisicionCentimos: Centimos,
  }),
  /** Letra b): se deduce en el ejercicio en que se abona la cantidad a cuenta. */
  Schema.TaggedStruct("PagoACuenta", {
    fechaPago: FechaCivil,
    cantidadACuentaCentimos: Centimos,
    valorAdquisicionCentimos: Centimos,
  }),
])
export type VehiculoElectrico = typeof VehiculoElectrico.Type

export const VehiculosElectricos = Schema.Struct({
  vehiculo: Schema.NullOr(VehiculoElectrico),
  /** Cantidades del punto de recarga cuya instalación finaliza en el ejercicio. */
  puntoRecargaCentimos: Centimos,
})
export type VehiculosElectricos = typeof VehiculosElectricos.Type

export const InversionEmpresarial = Schema.Struct({
  /** Deducción generada en el ejercicio (arts. 35–39 LIS vía art. 68.2 LIRPF). */
  deduccionGeneradaCentimos: Centimos,
  /** Deducciones pendientes de ejercicios anteriores. */
  deduccionesPendientesCentimos: Schema.optionalKey(Centimos),
  /** True si los gastos I+D+i superan el 10 % de la cuota íntegra minorada (límite del 50 % en lugar del 25 %, art. 39.1 LIS). */
  limiteElevado50PorCiento: Schema.Boolean,
  /** Reparto legal: 50/50 por defecto (arts. 67.1 y 77.1) o 100 % estatal (p. ej. inversión de beneficios). */
  repartoGravamen: Schema.optionalKey(
    Schema.Literals(["mitad", "estatal"])
  ),
})
export type InversionEmpresarial = typeof InversionEmpresarial.Type

export const PatrimonioHistorico = Schema.Struct({
  /** Inversiones y gastos del art. 68.5 LIRPF (15 %, tope independiente del 10 % de la base liquidable). */
  inversionesYGastosCentimos: Centimos,
})
export type PatrimonioHistorico = typeof PatrimonioHistorico.Type

export const CuentaAhorroEmpresa = Schema.Struct({
  /** Depósitos en cuenta ahorro-empresa (art. 68.6 LIRPF, vigente 2012–2014: 15 % sobre máximo 9.000 €). */
  aportacionesCentimos: Centimos,
})
export type CuentaAhorroEmpresa = typeof CuentaAhorroEmpresa.Type

export const Autoconsumo2026 = Schema.Struct({
  /**
   * Cantidades satisfechas por instalación individual de autoconsumo en
   * inmueble propiedad del contribuyente (incluya o no sistema de
   * almacenamiento / batería): deducción del 10 % (DA 62.ª.1 LIRPF, RDL 7/2026).
   */
  cantidadesIndividual10Centimos: Centimos,
  /**
   * Cantidades satisfechas por propietarios de viviendas en edificios de uso
   * predominantemente residencial: deducción del 20 % (DA 62.ª.2 LIRPF, RDL 7/2026).
   */
  cantidadesEdificioResidencial20Centimos: Centimos,
  /**
   * Indica si la instalación individual incorpora almacenamiento (batería);
   * no altera el porcentaje del 10 % del apartado 1 de la DA 62.ª.
   */
  conAlmacenamiento: Schema.optionalKey(Schema.Boolean),
})
export type Autoconsumo2026 = typeof Autoconsumo2026.Type

export const ComprobacionPatrimonialArt70 = Schema.Struct({
  patrimonioInicialCentimos: Schema.Int,
  patrimonioFinalCentimos: Schema.Int,
  /** Variación de valor de bienes preexistentes (art. 70.2 LIRPF: no computa para el incremento). */
  variacionValorSinInversionCentimos: Schema.optionalKey(Schema.Int),
})
export type ComprobacionPatrimonialArt70 =
  typeof ComprobacionPatrimonialArt70.Type

export const EntradaDeduccionesEstatales = Schema.Struct({
  ejercicio: Ejercicio,
  bases: Schema.Struct({
    imponibleGeneralCentimos: Schema.Int,
    imponibleAhorroCentimos: Centimos,
    liquidableGeneralCentimos: Schema.Int,
    liquidableAhorroCentimos: Centimos,
  }),
  cuotasIntegras: Schema.Struct({
    estatalCentimos: Centimos,
    autonomicaCentimos: Centimos,
  }),
  viviendaHabitual: Schema.NullOr(ViviendaHabitual),
  alquilerViviendaHabitual: Schema.NullOr(AlquilerViviendaHabitual),
  donativos: Schema.NullOr(Donativos),
  empresasNuevaCreacion: Schema.Array(SuscripcionEmpresa),
  eficienciaEnergetica: Schema.NullOr(EficienciaEnergetica),
  vehiculosElectricos: Schema.NullOr(VehiculosElectricos),
  inversionEmpresarial: Schema.optionalKey(
    Schema.NullOr(InversionEmpresarial)
  ),
  patrimonioHistorico: Schema.optionalKey(Schema.NullOr(PatrimonioHistorico)),
  cuentaAhorroEmpresa: Schema.optionalKey(Schema.NullOr(CuentaAhorroEmpresa)),
  autoconsumo2026: Schema.optionalKey(Schema.NullOr(Autoconsumo2026)),
  comprobacionPatrimonial: Schema.optionalKey(
    Schema.NullOr(ComprobacionPatrimonialArt70)
  ),
  /**
   * Deducción por rentas obtenidas en Ceuta o Melilla (art. 68.4 LIRPF),
   * calculada en su módulo (F7) y separada de `ajenas` para impedir doble
   * aplicación.
   */
  ceutaYMelilla: Schema.optionalKey(
    Schema.Struct({
      estatalCentimos: Centimos,
      autonomicaCentimos: Centimos,
    })
  ),
  /**
   * Otras deducciones calculadas fuera de este módulo (excluyendo art. 68.4,
   * que entra en `ceutaYMelilla`) que comparten suma y suelo: deducciones
   * autonómicas del art. 77.1.b) u otros importes ya liquidados.
   */
  ajenas: Schema.Struct({
    articulo68EstatalCentimos: Centimos,
    articulo68AutonomicaCentimos: Centimos,
    autonomicasCentimos: Centimos,
  }),
})
export type EntradaDeduccionesEstatales =
  typeof EntradaDeduccionesEstatales.Type
