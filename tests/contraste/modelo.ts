/**
 * Contrato de las suites de contraste independiente.
 *
 * Una suite es un conjunto de casos con hechos del contribuyente y los
 * importes que fija un oráculo externo al motor. Nada aquí importa de `lib/`.
 * Hay dos clases de oráculo:
 *
 * - Renta WEB Open: verdad. Sus casillas fijan la nota del motor.
 * - Banco normativo (doble cálculo ciego con arbitraje sobre la norma
 *   consolidada, corte 2026-11-29): regresión. Detecta cualquier cambio del
 *   motor frente a la norma verificada.
 */

export type Centimos = number

export const CAMPOS_BANCO = [
  "gasto_art19_f",
  "reduccion_art20",
  "base_imponible_general",
  "base_imponible_ahorro",
  "reducciones_base",
  "base_liquidable_general",
  "base_liquidable_ahorro",
  "minimo_estatal",
  "minimo_autonomico",
  "cuota_integra_estatal",
  "cuota_integra_autonomica",
  "cuota_liquida_estatal",
  "cuota_liquida_autonomica",
  "cuota_liquida_total",
] as const

export type CampoBanco = (typeof CAMPOS_BANCO)[number]

export type Tenencia =
  | {
      readonly _tag: "Fechas"
      readonly adquisicion: string
      readonly transmision: string
      /** Unidad más fina que consta en el enunciado; el resto se fija a mitad de periodo. */
      readonly precision: "dia" | "mes" | "anio"
    }
  | { readonly _tag: "MasDeAnios"; readonly anios: number }
  /** El enunciado no fija la tenencia (irrelevante para clasificar desde 2015). */
  | { readonly _tag: "NoConsta" }

export interface Transmision {
  readonly elemento: "acciones" | "inmueble_urbano"
  /** Ganancia positiva o pérdida negativa. */
  readonly resultado: Centimos
  readonly tenencia: Tenencia
  readonly adquisicionOnerosa: boolean
  readonly vinculada: boolean
  readonly recompra: boolean
  readonly reinversionRentaVitalicia: {
    readonly importeTransmision: Centimos
    readonly importeReinvertido: Centimos
  } | null
}

export interface Discapacidad {
  readonly grado: number
  readonly asistencia: boolean
}

export interface PeriodoCivilContraste {
  readonly desde: string
  readonly hasta: string
}

export interface PeriodoAnualidadContraste extends PeriodoCivilContraste {
  readonly importe: Centimos
}

export interface AnualidadPorHijoContraste {
  /** Índice en `descendientes`, o `null` si el hijo no figura en `descendientes`. */
  readonly descendienteIndice: number | null
  readonly obligacionJudicial: boolean
  readonly periodosConvivencia?: ReadonlyArray<PeriodoCivilContraste>
  readonly periodosAnualidad?: ReadonlyArray<PeriodoAnualidadContraste>
  readonly importe?: Centimos
}

export interface Descendiente {
  readonly edad: number
  readonly fallecimiento: { readonly mes: number } | null
  readonly adopcion: { readonly ejercicioInscripcion: number } | null
  readonly periodosConvivencia?: ReadonlyArray<PeriodoCivilContraste>
}

export interface Ascendiente {
  readonly edad: number
  readonly discapacidad: Discapacidad | null
  readonly mesesConvivencia: number
}

export type AlquilerLocal =
  | { readonly _tag: "Neto"; readonly neto: Centimos }
  | {
      readonly _tag: "IngresosYGastos"
      readonly ingresos: Centimos
      readonly gastos: Centimos
    }

export interface HechosCaso {
  readonly edad: number
  readonly trabajo: {
    readonly integro: Centimos
    /** Cotización real del empleado; 0 si el enunciado no la menciona (convención del banco). */
    readonly cotizacionesTrabajador: Centimos
    readonly prolongacionLaboralTras65: boolean
    readonly gastosDefensaJuridica: Centimos
    /** Cuotas sindicales (art. 19.2.d), sin límite; ausente = 0. */
    readonly cuotasSindicales?: Centimos
    /** Cuotas de colegio profesional de colegiación obligatoria (art. 19.2.d), sujetas a su límite propio; ausente = 0. */
    readonly cuotasColegioProfesionalObligatorio?: Centimos
  } | null
  readonly discapacidadContribuyente: Discapacidad | null
  readonly interesesCapitalMobiliario: Centimos
  readonly alquilerLocal: AlquilerLocal | null
  readonly transmisiones: ReadonlyArray<Transmision>
  readonly perdidasNoTransmision: Centimos
  readonly saldosPendientesPerdidasAhorro: ReadonlyArray<{
    readonly ejercicioOrigen: number
    readonly importe: Centimos
  }>
  readonly descendientes: ReadonlyArray<Descendiente>
  /** Progenitores con igual derecho al mínimo por descendientes (1 = único titular). */
  readonly titularesMinimoDescendientes: 1 | 2
  readonly ascendientes: ReadonlyArray<Ascendiente>
  readonly anualidadesAlimentosHijos: Centimos
  /** Detalle acreditado por hijo y períodos sin solapamiento (STS 1054/2026); ausente si el enunciado no lo aporta. */
  readonly anualidadesAlimentosDetalle?: ReadonlyArray<AnualidadPorHijoContraste>
  readonly aportacionesPlanPensiones: Centimos
  /** Deducción autonómica ya acreditada y cuantificada como dato del enunciado. */
  readonly deduccionAutonomicaCuantificada: Centimos
}

/**
 * Importe que, sin redondear, acaba exactamente en medio céntimo: el céntimo
 * consignado lo decide el desempate, no la aritmética. Una aplicación de
 * escala mueve la cuota íntegra y, con ella, la líquida; una parte de una
 * deducción en cuota solo mueve la líquida.
 */
export type EmpateMedioCentimo =
  | {
      readonly _tag: "Escala"
      /** Ruta dentro de `desglose.escalas` del banco, p. ej. `ahorro_estatal` o `general_autonomica.minimo`. */
      readonly escala: string
      readonly lado: "estatal" | "autonomica"
      /** +1 si la aplicación suma a la cuota; -1 si resta (escala sobre el mínimo). */
      readonly signo: 1 | -1
      readonly baseEuros: number
      readonly sinRedondearEuros: number
    }
  | {
      readonly _tag: "Deduccion"
      /** Casilla del Modelo 100 del ejercicio que consigna la parte deducida. */
      readonly casilla: string
      readonly lado: "estatal" | "autonomica"
      /** La parte deducida resta de la cuota líquida. */
      readonly signo: -1
      /** Importe total de la deducción, ya consignado, del que sale la parte. */
      readonly baseEuros: number
      readonly sinRedondearEuros: number
    }

export interface EscenarioCondicionado {
  readonly supuesto: string
  readonly cuotaLiquidaAutonomica: Centimos
  readonly cuotaLiquidaTotal: Centimos
}

/**
 * Deducción que separa la cuota líquida de la íntegra en el oráculo. Un caso
 * sin ninguna pertenece al primer corte (escalas, mínimos, trabajo y ahorro).
 */
export type DeduccionEnCuota =
  | "autonomica"
  /** Importe autonómico ya cuantificado en los hechos; el caso prueba su límite. */
  | "autonomica_dada_en_hechos"
  /** La deducción depende de un hecho que el enunciado no fija; hay escenarios. */
  | "autonomica_por_escenario"
  | "ceuta_melilla_art_68_4"

export interface CasoContraste {
  readonly id: string
  readonly ejercicio: number
  readonly territorio: string
  readonly categoria: string
  /** Contraejemplo de `defectos-verificados.json` que el caso materializa. */
  readonly defecto: string | null
  readonly estadoBanco: string
  readonly hechosTexto: string
  readonly hechos: HechosCaso
  /**
   * Importes del oráculo. `null`: dependen de un escenario. Ausente: el
   * oráculo no fija esa casilla y no se contrasta.
   */
  readonly esperado: Readonly<Partial<Record<CampoBanco, Centimos | null>>>
  /** Vacío = primer corte. */
  readonly deducciones: ReadonlyArray<DeduccionEnCuota>
  readonly empates: ReadonlyArray<EmpateMedioCentimo>
  readonly escenarios: ReadonlyArray<EscenarioCondicionado>
  readonly deduccionAutonomica: {
    readonly estado: string
    readonly adicionalVerificada: Centimos | null
  }
  readonly arbitraje: string | null
  /** Solo en suites de Renta WEB Open: de dónde sale cada casilla observada. */
  readonly trazabilidad?: TrazabilidadOpen
}

/**
 * Captura de Renta WEB Open de la que salen los importes de un caso. `casillas`
 * guarda todo lo que Open mostró, también lo que el contraste no usa; `esperado`
 * toma las casillas cuyo número coincide con el del Modelo 100 del año y las de
 * `equivalencias`.
 */
export interface TrazabilidadOpen {
  readonly campana: number
  /** Atributos de la cabecera de la sesión guardada (`VersionReglas`, `VersionModelo`, `FechaCreacion`), si constan. */
  readonly sesion: Readonly<Record<string, string>> | null
  /** Lote de captura declarado por la fuente (p. ej. `historico-20261104`), si consta. */
  readonly lote: string | null
  readonly fuente: FuenteVerificada
  /** Huellas de la sesión (SES) y del impreso (PDF) originales; los bytes viven fuera de Git salvo que se indique. */
  readonly huellas: Readonly<Record<string, string>>
  /** Casilla → importe observado. Solo casillas acreditadas (PDF y SES iguales) o leídas de la sesión con correspondencia verificada. */
  readonly casillas: Readonly<Record<string, Centimos>>
  /** Cómo se obtuvo cada casilla: `pdf=ses` o la variable de la sesión. */
  readonly lectura: string
  /**
   * Campo de `esperado` leído de otra casilla que lo iguala en estos hechos,
   * porque Open no muestra la del Modelo 100: la cuota general (0532, 0533)
   * es la cuota íntegra (0545, 0546) sin base del ahorro.
   */
  readonly equivalencias: Readonly<Partial<Record<CampoBanco, string>>>
}

export interface CasoExcluido {
  readonly id: string
  readonly fuente: string
  readonly motivo: string
}

export interface Modelo100Ejercicio {
  readonly estado: string
  /** Casillas del impreso definitivo; `null` mientras el modelo del ejercicio no está publicado. */
  readonly casillas: Readonly<Partial<Record<CampoBanco, string>>> | null
}

export interface FuenteVerificada {
  readonly archivo: string
  readonly sha256: string
}

export interface OraculoSuite {
  readonly tipo: "renta-web-open" | "banco-normativo"
  /** `verdad` fija la nota del motor; `regresion` vigila cambios frente a la norma verificada. */
  readonly rol: "verdad" | "regresion"
  readonly descripcion: string
}

export interface SuiteContraste {
  readonly nombre: string
  readonly oraculo: OraculoSuite
  readonly procedencia: {
    readonly corte: string
    readonly ubicacion: string
    readonly manifiesto: FuenteVerificada
    readonly fuentes: ReadonlyArray<FuenteVerificada>
    readonly generador: string
  }
  readonly convenciones: string
  /** Casillas del Modelo 100 por ejercicio, si la suite las conoce. */
  readonly modelo100: Readonly<Record<string, Modelo100Ejercicio>>
  readonly casos: ReadonlyArray<CasoContraste>
  /** Capturas de la fuente que no entran en la suite, con su motivo. */
  readonly excluidos?: ReadonlyArray<CasoExcluido>
}
