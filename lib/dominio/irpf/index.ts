/**
 * Punto de entrada público y puro de navegador del motor fiscal IRPF.
 *
 * - 0 imports de Node ni de Next.js: apto para ejecución directa en cliente.
 * - Expone la liquidación anual unificada (`liquidarAnualUnificada`), los
 *   cortes de dominio, el simulador de retenciones, la correspondencia anual
 *   del Modelo 100, la cobertura documental sellada y el inicializador único
 *   del catálogo normativo (`crearMotorIrpf`) respaldado por `ManagedRuntime`.
 */
import { Effect, type Exit, type Layer, ManagedRuntime } from "effect"

import {
  CatalogoNormativo,
  type ServicioCatalogoNormativo,
  SinCobertura,
} from "../../catalogo/catalogo-normativo"
import type { CatalogoInvalido } from "../../catalogo/compilar"
import type { CoberturaCatalogo, Consulta, Resolucion } from "../../catalogo/consulta"
import {
  componentes,
  gravamenes,
  residencias,
  type Componente,
  type DecimalCanonico,
  type FechaCivil as FechaCivilCatalogo,
  type Gravamen,
  type Residencia,
  type Sha256,
} from "../../catalogo/esquema"
import {
  consultarProcedenciaLegal,
  listarPasajesLegales,
  obtenerPasajeLegal,
  type ConsultaProcedenciaLegal,
  type FacsimilReferencia,
  type ReferenciaLegalBoe,
  type ResultadoConsultaLegal,
  type VigenciaNormativa,
} from "../../procedencia/consulta-pura"
import {
  ETAPAS_PROCEDENCIA,
  VINCULOS_PROCEDENCIA,
  buscarPasosProcedenciaPorComponenteCatalogo,
  buscarPasosProcedenciaPorEtapa,
  resumenCoberturaProcedencia,
  type EtapaProcedencia,
  type VinculoPasoProcedencia,
} from "../../procedencia/vinculo-catalogo"
import type { AnioFiscal } from "../normativa/anio-fiscal"
import {
  auditar,
  auditarDeclaracionExterna,
  contrastarGrafoConDeclaracionExterna,
  type CodigoHipotesisDivergencia,
  type CoincidenciaNodo,
  type DiferenciaMonetaria,
  type DivergenciaDerivada,
  type DivergenciaRaiz,
  type EntradaAuditoriaDeclaracion,
  type ErrorAuditoriaDeclaracion,
  type HipotesisDivergencia,
  type ResultadoAuditoria,
  type ResumenAuditoria,
} from "./auditoria/auditar"
import {
  CentimosExactos,
  DeclaracionExternaEntradaSchema,
  ErrorParseoDeclaracionExterna,
  ImporteExterno,
  NumeroCasillaModelo100,
  parsearDeclaracionExterna,
  type DeclaracionExterna,
  type DeclaracionExternaParseada,
  type EntradaExternaResuelta,
} from "./auditoria/declaracion-externa"
import {
  formatearAuditoriaMarkdown,
  formatearConsultaLegalMarkdown,
  formatearLiquidacionMarkdown,
} from "./auditoria/formato-markdown"
import {
  construirGrafoProcedencia,
  formatearCentimosBigInt,
  type CifraFiscalConProcedencia,
  type EntradaNodo,
  type EtapaNodoProcedencia,
  type GrafoProcedencia,
  type IdNodoCore,
  type IdNodoProcedencia,
  type NodoProcedencia,
  type ReglaPropagacionNodo,
} from "./auditoria/grafo-procedencia"
import {
  AGRICOLA_MODULOS,
  EMPRESARIAL_MODULOS,
  EMPRESARIAL_SUJETA_IVA,
  SANITARIA_EXENTA_IVA,
  PERFILES_ACTIVIDAD,
  PROFESIONAL_SUJETA_IVA,
  type PerfilActividad,
} from "./autonomos/perfiles-actividad"
import {
  discapacidad33a64,
  discapacidad65OMas,
  sinDiscapacidad,
  type DiscapacidadFiscal,
  type FamiliarFiscal,
} from "./caso-fiscal-anual"
import type {
  CasillaCalculada,
  CierreCuotaDiferencial,
  OpcionesCierreCuotaDiferencial,
  SentidoResultado,
} from "./cuota-diferencial/cierre-cuota-diferencial"
import type { ErrorCuotaDiferencial } from "./cuota-diferencial/errores"
import type { PagoACuentaDeclarado } from "./cuota-diferencial/pagos-a-cuenta"
import {
  regularizarRetencionTrabajo,
  simularRetencionEspecialPensiones,
  simularRetencionTrabajo,
  type AscendienteRetencion,
  type ContratoRetencion,
  type DescendienteRetencion,
  type DiscapacidadRetencion,
  type EntradaRegularizacionRetencion,
  type EntradaRetencionEspecialPensiones,
  type EntradaRetencionTrabajo,
  type ErrorSimulacionRetencionTrabajo,
  type GradoDiscapacidad,
  type RegularizacionRetencionTrabajo,
  type SimulacionRetencionEspecialPensiones,
  type SimulacionRetencionTrabajo,
  type SituacionFamiliarRetencion,
  type TipoPerceptorRetencion,
} from "./cuota-diferencial/retencion-trabajo/simulador-retencion-trabajo"
import {
  CORRESPONDENCIA_ANUAL_MODELO_100,
  POLITICA_CUANTIZACION_CASILLA,
  correspondenciaAnualModelo100,
  estadoModelo100,
  numeroCasillaUnificada,
  ordenModelo100,
  proyectarModelo100Unificado,
  type CasillaModelo100Unificada,
  type ConceptoModelo100,
  type ConceptoModelo100PrevioCierre,
  type CorrespondenciaAnualModelo100,
  type EstadoModelo100,
  type EtapaCasillaModelo100,
  type IdCasilla,
  type ImporteCasilla,
  type ImporteCasillaCuantizado,
  type OrdenModelo100,
  type ProyeccionModelo100,
} from "./cuotas/casilla-modelo-100"
import {
  EtapaCorte1,
  LiquidacionCorte1NoDeterminada,
  ReglaPendienteCorte1,
} from "./errores-corte1"
import {
  EtapaCorte2,
  LiquidacionCorte2NoDeterminada,
  ReglaPendienteCorte2,
} from "./errores-corte2"
import {
  liquidarAnualUnificada,
  type DeclaracionAnualUnificada,
  type EntradaLiquidacionAnualUnificada,
  type LiquidacionAnualUnificada,
} from "./liquidar-anual-unificada"
import {
  liquidarCorte1,
  type AnualidadesAlimentosHijosCorte1,
  type DeduccionesEstatalesCorte1,
  type HechosCorte1,
  type LiquidacionCorte1,
  type PasoCorte1,
  type TrabajoCorte1,
} from "./liquidar-corte1"
import {
  liquidarCorte2Autonomo,
  type ActividadCorte2,
  type ActividadDirectaCorte2,
  type ActividadLiquidada,
  type ActividadObjetivaCorte2,
  type CotizacionRetaCorte2,
  type HechosCorte2,
  type LiquidacionCorte2,
  type MetodoEstimacion,
  type Modelo130Corte2,
  type Modelo131Corte2,
  type PagosACuentaCorte2,
  type PagosACuentaLiquidados,
  type PasoCorte2,
  type TrimestreCorte2,
} from "./liquidar-corte2"
import {
  conMovilidad,
  opcionTransitoria2015,
  sinMovilidad,
  todoElTrabajo,
  type AtribucionIncrementos,
  type GastosTrabajoDeclarados,
  type MovilidadGeografica,
} from "./trabajo/rendimiento-trabajo"
import {
  DEVENGO_ORDINARIO,
  type Devengo,
  type FechaCivil,
} from "./trabajo/traza-normativa"

export {
  // Motor unificado, auditoría inversa y cortes
  liquidarAnualUnificada,
  liquidarCorte1,
  liquidarCorte2Autonomo,
  auditar,
  auditarDeclaracionExterna,
  contrastarGrafoConDeclaracionExterna,
  construirGrafoProcedencia,
  parsearDeclaracionExterna,
  formatearCentimosBigInt,
  formatearLiquidacionMarkdown,
  formatearAuditoriaMarkdown,
  formatearConsultaLegalMarkdown,
  CentimosExactos,
  NumeroCasillaModelo100,
  ImporteExterno,
  DeclaracionExternaEntradaSchema,
  ErrorParseoDeclaracionExterna,
  // Retenciones
  simularRetencionTrabajo,
  regularizarRetencionTrabajo,
  simularRetencionEspecialPensiones,
  // Catálogo normativo K
  CatalogoNormativo,
  SinCobertura,
  residencias,
  gravamenes,
  componentes,
  // Modelo 100
  CORRESPONDENCIA_ANUAL_MODELO_100,
  POLITICA_CUANTIZACION_CASILLA,
  correspondenciaAnualModelo100,
  estadoModelo100,
  numeroCasillaUnificada,
  ordenModelo100,
  proyectarModelo100Unificado,
  // Procedencia sellada (proyección pura y consulta BOE)
  ETAPAS_PROCEDENCIA,
  VINCULOS_PROCEDENCIA,
  buscarPasosProcedenciaPorComponenteCatalogo,
  buscarPasosProcedenciaPorEtapa,
  resumenCoberturaProcedencia,
  consultarProcedenciaLegal,
  obtenerPasajeLegal,
  listarPasajesLegales,
  // Errores tipados del motor
  EtapaCorte1,
  LiquidacionCorte1NoDeterminada,
  ReglaPendienteCorte1,
  EtapaCorte2,
  LiquidacionCorte2NoDeterminada,
  ReglaPendienteCorte2,
  // Constructores de hechos y perfiles
  DEVENGO_ORDINARIO,
  sinDiscapacidad,
  discapacidad33a64,
  discapacidad65OMas,
  sinMovilidad,
  conMovilidad,
  opcionTransitoria2015,
  todoElTrabajo,
  SANITARIA_EXENTA_IVA,
  PROFESIONAL_SUJETA_IVA,
  EMPRESARIAL_SUJETA_IVA,
  EMPRESARIAL_MODULOS,
  AGRICOLA_MODULOS,
  PERFILES_ACTIVIDAD,
}

export type {
  // Tipos de liquidación unificada y auditoría inversa
  EntradaLiquidacionAnualUnificada,
  DeclaracionAnualUnificada,
  LiquidacionAnualUnificada,
  EntradaAuditoriaDeclaracion,
  ErrorAuditoriaDeclaracion,
  ResultadoAuditoria,
  ResumenAuditoria,
  CoincidenciaNodo,
  DiferenciaMonetaria,
  DivergenciaRaiz,
  DivergenciaDerivada,
  HipotesisDivergencia,
  CodigoHipotesisDivergencia,
  DeclaracionExterna,
  DeclaracionExternaParseada,
  EntradaExternaResuelta,
  GrafoProcedencia,
  NodoProcedencia,
  CifraFiscalConProcedencia,
  EntradaNodo,
  EtapaNodoProcedencia,
  IdNodoCore,
  IdNodoProcedencia,
  ReglaPropagacionNodo,
  // Corte 1 y Corte 2
  HechosCorte1,
  LiquidacionCorte1,
  PasoCorte1,
  TrabajoCorte1,
  DeduccionesEstatalesCorte1,
  AnualidadesAlimentosHijosCorte1,
  HechosCorte2,
  LiquidacionCorte2,
  PasoCorte2,
  ActividadCorte2,
  ActividadDirectaCorte2,
  ActividadObjetivaCorte2,
  ActividadLiquidada,
  CotizacionRetaCorte2,
  MetodoEstimacion,
  Modelo130Corte2,
  Modelo131Corte2,
  PagosACuentaCorte2,
  PagosACuentaLiquidados,
  TrimestreCorte2,
  PerfilActividad,
  // Cuota diferencial y retenciones
  CierreCuotaDiferencial,
  CasillaCalculada,
  OpcionesCierreCuotaDiferencial,
  PagoACuentaDeclarado,
  SentidoResultado,
  ErrorCuotaDiferencial,
  EntradaRetencionTrabajo,
  SimulacionRetencionTrabajo,
  EntradaRegularizacionRetencion,
  RegularizacionRetencionTrabajo,
  EntradaRetencionEspecialPensiones,
  SimulacionRetencionEspecialPensiones,
  ErrorSimulacionRetencionTrabajo,
  SituacionFamiliarRetencion,
  TipoPerceptorRetencion,
  GradoDiscapacidad,
  DiscapacidadRetencion,
  ContratoRetencion,
  DescendienteRetencion,
  AscendienteRetencion,
  // Modelo 100
  CorrespondenciaAnualModelo100,
  ProyeccionModelo100,
  CasillaModelo100Unificada,
  ConceptoModelo100,
  ConceptoModelo100PrevioCierre,
  EstadoModelo100,
  EtapaCasillaModelo100,
  IdCasilla,
  ImporteCasilla,
  ImporteCasillaCuantizado,
  OrdenModelo100,
  // Catálogo y calendario fiscal
  AnioFiscal,
  Residencia,
  Gravamen,
  Componente,
  DecimalCanonico,
  FechaCivilCatalogo,
  Sha256,
  CatalogoInvalido,
  CoberturaCatalogo,
  Consulta,
  Resolucion,
  ServicioCatalogoNormativo,
  // Procedencia sellada y consulta legal BOE
  EtapaProcedencia,
  VinculoPasoProcedencia,
  ReferenciaLegalBoe,
  FacsimilReferencia,
  VigenciaNormativa,
  ConsultaProcedenciaLegal,
  ResultadoConsultaLegal,
  // Constructores de hechos
  Devengo,
  FechaCivil,
  DiscapacidadFiscal,
  FamiliarFiscal,
  GastosTrabajoDeclarados,
  MovilidadGeografica,
  AtribucionIncrementos,
}

export type ErrorLiquidacionAnual = Effect.Error<
  ReturnType<typeof liquidarAnualUnificada>
>

export type ErrorLiquidacionCorte1 = Effect.Error<
  ReturnType<typeof liquidarCorte1>
>

export type ErrorLiquidacionCorte2 = Effect.Error<
  ReturnType<typeof liquidarCorte2Autonomo>
>

export interface OpcionesMotorIrpf {
  /**
   * Capa del catálogo normativo. Por defecto compila una única vez el catálogo
   * integrado `CatalogoNormativo.layer` (2012–2026).
   */
  readonly capaCatalogo?: Layer.Layer<CatalogoNormativo, CatalogoInvalido>
}

export interface MotorIrpf {
  /** Runtime gestionado único sobre el catálogo normativo K. */
  readonly runtime: ManagedRuntime.ManagedRuntime<
    CatalogoNormativo,
    CatalogoInvalido
  >
  /** Metadatos y servicio del catálogo normativo compilado una sola vez. */
  readonly catalogo: () => Promise<ServicioCatalogoNormativo>
  /** Ejecuta la liquidación anual unificada (lanza en error de dominio). */
  readonly liquidarAnual: (
    entrada: EntradaLiquidacionAnualUnificada
  ) => Promise<LiquidacionAnualUnificada>
  /** Ejecuta la liquidación anual unificada preservando errores tipados en `Exit`. */
  readonly liquidarAnualExit: (
    entrada: EntradaLiquidacionAnualUnificada
  ) => Promise<
    Exit.Exit<LiquidacionAnualUnificada, ErrorLiquidacionAnual | CatalogoInvalido>
  >
  /** Ejecuta solo el Corte 1 (hasta cuota líquida) preservando el `Exit` tipado. */
  readonly liquidarCorte1Exit: (
    hechos: HechosCorte1
  ) => Promise<
    Exit.Exit<LiquidacionCorte1, ErrorLiquidacionCorte1 | CatalogoInvalido>
  >
  /** Ejecuta el Corte 2 (actividad económica + cierre) preservando el `Exit` tipado. */
  readonly liquidarCorte2Exit: (
    hechos: HechosCorte2
  ) => Promise<
    Exit.Exit<LiquidacionCorte2, ErrorLiquidacionCorte2 | CatalogoInvalido>
  >
  /** Simula la retención del trabajo (arts. 82 a 86 RIRPF) preservando el `Exit`. */
  readonly simularRetencionExit: (
    entrada: EntradaRetencionTrabajo
  ) => Promise<
    Exit.Exit<
      SimulacionRetencionTrabajo,
      ErrorSimulacionRetencionTrabajo | CatalogoInvalido
    >
  >
  /** Construye el grafo de procedencia (DAG) con reglas BOE y entradas exactas. */
  readonly grafoProcedencia: (
    liquidacion: LiquidacionAnualUnificada
  ) => GrafoProcedencia
  /** Audita una declaración externa frente a la liquidación del motor (lanza en error). */
  readonly auditar: (
    peticion: EntradaAuditoriaDeclaracion
  ) => Promise<ResultadoAuditoria>
  /** Audita una declaración externa preservando errores tipados en `Exit`. */
  readonly auditarExit: (
    peticion: EntradaAuditoriaDeclaracion
  ) => Promise<
    Exit.Exit<ResultadoAuditoria, ErrorAuditoriaDeclaracion | CatalogoInvalido>
  >
  /** Libera el `ManagedRuntime` del catálogo. */
  readonly dispose: () => Promise<void>
}

/**
 * Inicializador único del motor fiscal para clientes en navegador o servidor.
 *
 * Compila `CatalogoNormativo.layer` una sola vez en un `ManagedRuntime` y
 * reutiliza el servicio compilado en todas las liquidaciones hasta `dispose()`.
 */
export const crearMotorIrpf = (opciones?: OpcionesMotorIrpf): MotorIrpf => {
  const capa = opciones?.capaCatalogo ?? CatalogoNormativo.layer
  const runtime = ManagedRuntime.make(capa)

  return {
    runtime,
    catalogo: () => runtime.runPromise(CatalogoNormativo.asEffect()),
    liquidarAnual: (entrada) =>
      runtime.runPromise(liquidarAnualUnificada(entrada)),
    liquidarAnualExit: (entrada) =>
      runtime.runPromiseExit(liquidarAnualUnificada(entrada)),
    liquidarCorte1Exit: (hechos) =>
      runtime.runPromiseExit(liquidarCorte1(hechos)),
    liquidarCorte2Exit: (hechos) =>
      runtime.runPromiseExit(liquidarCorte2Autonomo(hechos)),
    simularRetencionExit: (entrada) =>
      runtime.runPromiseExit(simularRetencionTrabajo(entrada)),
    grafoProcedencia: construirGrafoProcedencia,
    auditar: (peticion) => runtime.runPromise(auditar(peticion)),
    auditarExit: (peticion) => runtime.runPromiseExit(auditar(peticion)),
    dispose: () => runtime.dispose(),
  }
}
