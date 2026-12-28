// Tests and the CLI are Effect entry points: run the engine's public effect directly.
// @effect-diagnostics effect/strictEffectProvide:off
import { Effect, Result } from "effect"

import { CatalogoNormativo } from "../../lib/catalogo/catalogo-normativo"
import {
  liquidarIrpfAnual,
  type LiquidacionIrpfAnualCalculada,
} from "../../lib/dominio/irpf/liquidacion/liquidar-irpf-anual"
import { adaptarCaso } from "./adaptador"
import type {
  CampoBanco,
  CasoContraste,
  Centimos,
  DeduccionEnCuota,
  Modelo100Ejercicio,
  SuiteContraste,
} from "./modelo"

/** Campos contrastados, en el orden del procedimiento de liquidación. */
export const CAMPOS_CONTRASTE = [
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
  "cuota_integra_total",
  "cuota_liquida_estatal",
  "cuota_liquida_autonomica",
  "cuota_liquida_total",
] as const satisfies ReadonlyArray<CampoBanco | "cuota_integra_total">

export type CampoContraste = (typeof CAMPOS_CONTRASTE)[number]

export const REGLAS: Record<CampoContraste, string> = {
  gasto_art19_f: "Gastos deducibles del trabajo (art. 19.2)",
  reduccion_art20: "Reducción por rendimientos del trabajo (art. 20)",
  base_imponible_general:
    "Integración y compensación de la base general (arts. 45–48)",
  base_imponible_ahorro:
    "Integración y compensación de la base del ahorro (arts. 46 y 49)",
  reducciones_base: "Reducciones de la base imponible (arts. 50–55)",
  base_liquidable_general: "Base liquidable general (art. 50)",
  base_liquidable_ahorro: "Base liquidable del ahorro (art. 50)",
  minimo_estatal: "Mínimo personal y familiar estatal (arts. 56–61)",
  minimo_autonomico: "Mínimo personal y familiar autonómico (art. 56.3)",
  cuota_integra_estatal:
    "Escalas estatales y mínimo en cuota (arts. 63, 66; DA 35.ª 2012–2014)",
  cuota_integra_autonomica:
    "Escalas autonómicas y mínimo en cuota (arts. 74–76)",
  cuota_integra_total:
    "Escalas, mínimo en cuota y gravamen del ahorro (arts. 63–66, 74–76; DA 35.ª 2012–2014)",
  cuota_liquida_estatal: "Deducciones estatales de la cuota (arts. 67–68)",
  cuota_liquida_autonomica: "Deducciones autonómicas de la cuota (art. 77)",
  cuota_liquida_total:
    "Deducciones de la cuota y cuota líquida (arts. 67–68 y 77)",
}

/**
 * Dependencias directas de cada campo en el procedimiento. Una divergencia es
 * origen si ninguna dependencia directa diverge; si alguna diverge, puede ser
 * arrastre. Un intermedio que coincide corta la propagación: el gasto o la
 * reducción del trabajo mal publicados no contaminan una base correcta.
 */
const DEPENDENCIAS: Record<CampoContraste, ReadonlyArray<CampoContraste>> = {
  gasto_art19_f: [],
  reduccion_art20: [],
  base_imponible_general: ["gasto_art19_f", "reduccion_art20"],
  base_imponible_ahorro: [],
  reducciones_base: ["base_imponible_general"],
  base_liquidable_general: ["base_imponible_general", "reducciones_base"],
  base_liquidable_ahorro: ["base_imponible_ahorro"],
  minimo_estatal: [],
  minimo_autonomico: [],
  cuota_integra_estatal: [
    "base_liquidable_general",
    "base_liquidable_ahorro",
    "minimo_estatal",
  ],
  cuota_integra_autonomica: [
    "base_liquidable_general",
    "base_liquidable_ahorro",
    "minimo_autonomico",
  ],
  cuota_integra_total: [
    "base_liquidable_general",
    "base_liquidable_ahorro",
    "minimo_estatal",
    "minimo_autonomico",
  ],
  cuota_liquida_estatal: ["cuota_integra_estatal"],
  cuota_liquida_autonomica: ["cuota_integra_autonomica"],
  cuota_liquida_total: ["cuota_integra_total"],
}

type Lado = "estatal" | "autonomica"

/** Lados de la cuota a los que afecta un medio céntimo en una escala de ese lado. */
const LADOS_CAMPO: Partial<Record<CampoContraste, ReadonlyArray<Lado>>> = {
  cuota_integra_estatal: ["estatal"],
  cuota_integra_autonomica: ["autonomica"],
  cuota_integra_total: ["estatal", "autonomica"],
  cuota_liquida_estatal: ["estatal"],
  cuota_liquida_autonomica: ["autonomica"],
  cuota_liquida_total: ["estatal", "autonomica"],
}

const CAMPOS_ESCENARIO: Partial<
  Record<CampoContraste, "cuotaLiquidaAutonomica" | "cuotaLiquidaTotal">
> = {
  cuota_liquida_autonomica: "cuotaLiquidaAutonomica",
  cuota_liquida_total: "cuotaLiquidaTotal",
}

/** Importe que un motor expone para cada campo; ausente = no lo expone. */
export type Lecturas = Readonly<Partial<Record<CampoContraste, Centimos>>>

/**
 * Hipótesis de redondeo que reproduce el céntimo exacto de una discrepancia
 * de origen frente a Renta WEB Open. Indica compatibilidad, no acredita el
 * código de Open ni un criterio normativo; nunca cambia el veredicto ni
 * convierte una discrepancia en acierto.
 *
 * - `redondeo-por-cuantias-open`: basta redondear al céntimo (½ arriba, en
 *   decimal) cada cuantía intermedia antes de combinarlas.
 * - `redondeo-ieee754-open`: solo lo reproduce el cálculo en dobles en euros.
 */
export type ClasificacionDiscrepancia =
  | "redondeo-por-cuantias-open"
  | "redondeo-ieee754-open"

/**
 * Cálculo que reproduce una diferencia de un céntimo frente a Renta WEB Open
 * en un medio céntimo, con el modelo de dobles en euros y la hipótesis más
 * débil que ya la reproduce.
 */
export interface EvidenciaRedondeoIeee754Open {
  readonly hipotesis: ClasificacionDiscrepancia
  /** Importe en céntimos que produce el modelo binario de Renta WEB Open. */
  readonly centimosOpen: Centimos
  /** Paso de la traza donde se acredita el medio céntimo. */
  readonly paso: string
  /** Valor exacto en euros situado en el medio céntimo (p. ej. "3109.695"). */
  readonly medioCentimoExacto: string
  /** Representación decimal más corta del doble binario en euros. */
  readonly dobleEuros: string
  /** Casilla intermedia que Open muestra y confirma ese redondeo, si existe. */
  readonly casillaIntermedia?: {
    readonly numero: string
    readonly centimosOpen: Centimos
  }
}

/** Salida de un motor para un caso: lecturas o por qué no las hay. */
export type SalidaMotor =
  | {
      readonly _tag: "Inexpresable"
      readonly motivos: ReadonlyArray<string>
    }
  | {
      readonly _tag: "Liquidacion"
      readonly sustituciones: ReadonlyArray<string>
      readonly lecturas: Lecturas
      /**
       * Lecturas que el propio motor recalcula con el otro céntimo de cada
       * medio céntimo de su traza que no fija el Modelo 100. Vacío si no hay
       * o si el motor no las recalcula.
       */
      readonly desempates: ReadonlyArray<Lecturas>
      /**
       * Lecturas con otra lectura de la norma donde su texto no fija el
       * punto de redondeo (la reducción mixta de la DA 47.ª.1 LIRPF en
       * 2018), con cada desempate. Vacío o ausente si no hay.
       */
      readonly lecturasNormativas?: ReadonlyArray<Lecturas>
      /**
       * Importes de los modelos de redondeo compatibles con Open frente al
       * cálculo decimal exacto, solo para campos con medio céntimo en la traza.
       */
      readonly redondeosIeee754Open?: Readonly<
        Partial<Record<CampoContraste, EvidenciaRedondeoIeee754Open>>
      >
    }
  | {
      readonly _tag: "NoSoportado"
      readonly sustituciones: ReadonlyArray<string>
      readonly motivo: string
    }
  | {
      readonly _tag: "Error"
      readonly sustituciones: ReadonlyArray<string>
      readonly mensaje: string
    }

/** Un motor contrastable: adapta el caso a su contrato, liquida y lee los campos. */
export interface MotorContraste {
  readonly nombre: string
  readonly ejecutar: (caso: CasoContraste) => SalidaMotor
}

/**
 * Lectura de cada campo en la salida tipada del motor. `undefined` = el
 * contrato no expone esa casilla. El motor no distingue base imponible y
 * liquidable del ahorro (son el mismo valor en su código), ni separa cuota
 * estatal y autonómica; la suma 545+546 se reconstruye de sus cuatro cuotas.
 */
const LECTURAS: Record<
  CampoContraste,
  ((r: LiquidacionIrpfAnualCalculada) => Centimos) | undefined
> = {
  gasto_art19_f: (r) => r.gastosDeduciblesTrabajoCentimos,
  reduccion_art20: (r) => r.reduccionRendimientosTrabajoCentimos,
  base_imponible_general: (r) => r.baseImponibleGeneralCentimos,
  base_imponible_ahorro: (r) => r.baseLiquidableAhorroCentimos,
  reducciones_base: (r) =>
    r.baseImponibleGeneralCentimos - r.baseLiquidableGeneralCentimos,
  base_liquidable_general: (r) => r.baseLiquidableGeneralCentimos,
  base_liquidable_ahorro: (r) => r.baseLiquidableAhorroCentimos,
  minimo_estatal: undefined,
  minimo_autonomico: undefined,
  cuota_integra_estatal: undefined,
  cuota_integra_autonomica: undefined,
  cuota_integra_total: (r) =>
    r.cuotaIntegraGeneralCentimos -
    r.cuotaMinimoPersonalCentimos +
    r.cuotaIntegraAhorroCentimos -
    r.cuotaMinimoPersonalAhorroCentimos,
  cuota_liquida_estatal: undefined,
  cuota_liquida_autonomica: undefined,
  cuota_liquida_total: (r) => r.cuotaLiquidaCentimos,
}

export type EstadoCampo =
  | "coincide"
  | "discrepa"
  | "no_expuesto"
  /**
   * Afectado por un medio céntimo que lista el banco o que el motor
   * recalcula: coincide con la convención del banco (mitad hacia arriba).
   */
  | "empate_mitad_arriba"
  /** Afectado por un medio céntimo: coincide con otro desempate (mitad hacia abajo). */
  | "empate_otro_desempate"
  /**
   * El importe cambia con una lectura de la norma que su texto no descarta
   * y el oráculo da el de una de ellas, sea la principal u otra.
   */
  | "lectura_no_fijada"
  /** Sin importe único: depende de un hecho no fijado; coincide con un escenario. */
  | "escenario"
  /** El oráculo de la suite no fija esta casilla. */
  | "sin_oraculo"

export interface CampoContrastado {
  readonly campo: CampoContraste
  readonly casilla: string | null
  readonly esperado: Centimos | null
  readonly obtenido: Centimos | null
  readonly estado: EstadoCampo
  /** Obtenido menos esperado, en céntimos, cuando ambos existen. */
  readonly delta: Centimos | null
  /** La divergencia puede venir de una dependencia que también diverge. */
  readonly arrastre: boolean
  /** Importes admisibles si el campo depende de un empate o de un escenario. */
  readonly admisibles?: ReadonlyArray<Centimos>
  readonly escenario?: string
  /** Hipótesis de redondeo que reproduce la discrepancia de origen, si la hay. */
  readonly clasificacion?: ClasificacionDiscrepancia
  readonly evidenciaRedondeo?: EvidenciaRedondeoIeee754Open
}

export type Veredicto =
  | "coincide"
  /** Ningún campo con lectura en el motor tiene importe en el oráculo: no hay nada que contrastar. */
  | "sin_cobertura"
  | "discrepa"
  | "empate_pendiente"
  /** Depende de una lectura de la norma que su texto no fija; nunca es acierto. */
  | "lectura_pendiente"
  | "condicionado"
  | "inexpresable"
  | "no_soportado"
  | "error_motor"

export interface ResultadoCaso {
  readonly id: string
  readonly ejercicio: number
  readonly territorio: string
  readonly categoria: string
  readonly defecto: string | null
  /** Vacío = primer corte (escalas, mínimos, trabajo y ahorro, sin deducciones en cuota). */
  readonly deducciones: ReadonlyArray<DeduccionEnCuota>
  readonly veredicto: Veredicto
  /** Veredicto restringido a los campos hasta la cuota íntegra, que no dependen de deducciones. */
  readonly veredictoHastaCuotaIntegra: Veredicto
  readonly sustituciones: ReadonlyArray<string>
  readonly motivos: ReadonlyArray<string>
  readonly mensajeMotor: string | null
  readonly empates: number
  readonly campos: ReadonlyArray<CampoContrastado>
  /** Campos que divergen sin que diverja ninguna de sus dependencias. */
  readonly origenes: ReadonlyArray<CampoContraste>
}

export const casilla = (
  campo: CampoContraste,
  modelo: Modelo100Ejercicio | undefined
): string | null => {
  const casillas = modelo?.casillas
  if (casillas === null || casillas === undefined) return null
  // Un total solo tiene casilla si el oráculo conoce las dos partes.
  const suma = (estatal?: string, autonomica?: string) =>
    estatal === undefined || autonomica === undefined
      ? null
      : `${estatal}+${autonomica}`
  if (campo === "cuota_integra_total") {
    return suma(
      casillas.cuota_integra_estatal,
      casillas.cuota_integra_autonomica
    )
  }
  if (campo === "cuota_liquida_total") {
    return suma(
      casillas.cuota_liquida_estatal,
      casillas.cuota_liquida_autonomica
    )
  }
  return casillas[campo] ?? null
}

/**
 * Suma de dos casillas parciales del oráculo: ausente si falta alguna; `null`
 * (escenario) si alguna depende de un escenario.
 */
const sumaPartes = (
  estatal: Centimos | null | undefined,
  autonomica: Centimos | null | undefined
): Centimos | null | undefined => {
  if (estatal === undefined || autonomica === undefined) return undefined
  return estatal === null || autonomica === null ? null : estatal + autonomica
}

/**
 * Importe del oráculo para un campo. Los totales de cuota se reconstruyen de
 * sus partes estatal y autonómica cuando el oráculo (p. ej. Renta WEB Open)
 * muestra las dos casillas y no el total: el motor solo expone el total.
 */
const esperadoCampo = (
  caso: CasoContraste,
  campo: CampoContraste
): Centimos | null | undefined => {
  const { esperado } = caso
  switch (campo) {
    case "cuota_integra_total":
      return sumaPartes(
        esperado.cuota_integra_estatal,
        esperado.cuota_integra_autonomica
      )
    case "cuota_liquida_total":
      return esperado.cuota_liquida_total !== undefined
        ? esperado.cuota_liquida_total
        : sumaPartes(
            esperado.cuota_liquida_estatal,
            esperado.cuota_liquida_autonomica
          )
    default:
      return esperado[campo]
  }
}

/** Campos posteriores a la cuota íntegra: dependen de las deducciones en cuota. */
const CAMPOS_TRAS_DEDUCCIONES: ReadonlySet<CampoContraste> = new Set([
  "cuota_liquida_estatal",
  "cuota_liquida_autonomica",
  "cuota_liquida_total",
])

/**
 * Importes que daría cada combinación de desempates. El banco redondea los
 * medios céntimos hacia arriba; la alternativa resta un céntimo a esa
 * aplicación de escala o parte de deducción (con el signo con que entra en
 * la cuota). Una deducción no mueve la cuota íntegra.
 */
const importesPorDesempate = (
  caso: CasoContraste,
  campo: CampoContraste,
  esperado: Centimos
) => {
  const lados = LADOS_CAMPO[campo] ?? []
  const afectados = caso.empates.filter(
    (e) =>
      lados.includes(e.lado) &&
      (e._tag === "Escala" || CAMPOS_TRAS_DEDUCCIONES.has(campo))
  )
  if (afectados.length === 0) return []
  const combinaciones = Array.from(
    { length: 2 ** afectados.length },
    (_, mascara) =>
      afectados.reduce(
        (importe, empate, i) =>
          ((mascara >> i) & 1) === 1 ? importe - empate.signo : importe,
        esperado
      )
  )
  return [...new Set(combinaciones)]
}

type CampoSinDependencias = Omit<CampoContrastado, "delta" | "arrastre">

const contrastarCampo = (
  caso: CasoContraste,
  campo: CampoContraste,
  lecturas: Lecturas,
  desempates: ReadonlyArray<Lecturas>,
  lecturasNormativas: ReadonlyArray<Lecturas>,
  modelo: Modelo100Ejercicio | undefined
): CampoSinDependencias => {
  const obtenidoOAusente = lecturas[campo]
  const esperadoOAusente = esperadoCampo(caso, campo)
  const esperado = esperadoOAusente ?? null
  const base = { campo, casilla: casilla(campo, modelo), esperado }
  if (obtenidoOAusente === undefined)
    return { ...base, obtenido: null, estado: "no_expuesto" }
  const obtenido = obtenidoOAusente
  if (esperadoOAusente === undefined)
    return { ...base, obtenido, estado: "sin_oraculo" }

  if (esperado === null) {
    const clave = CAMPOS_ESCENARIO[campo]
    const escenarios = clave === undefined ? [] : caso.escenarios
    const encaje = escenarios.find(
      (e) => clave !== undefined && e[clave] === obtenido
    )
    const admisibles = escenarios.flatMap((e) =>
      clave === undefined ? [] : [e[clave]]
    )
    return encaje === undefined
      ? { ...base, obtenido, estado: "discrepa", admisibles }
      : {
          ...base,
          obtenido,
          estado: "escenario",
          admisibles,
          escenario: encaje.supuesto,
        }
  }

  // Empates del oráculo: importes que el banco daría con cada desempate.
  // Empates del motor: importes que el motor recalcula con el otro céntimo;
  // solo cuentan en los campos que de verdad cambian, y nunca absuelven un
  // importe que no coincide con ningún desempate del banco.
  const porDesempate = importesPorDesempate(caso, campo, esperado)
  const importes = (alternativas: ReadonlyArray<Lecturas>) =>
    alternativas.flatMap((d) => {
      const importe = d[campo]
      return importe === undefined ? [] : [importe]
    })
  const delMotor = [...new Set([obtenido, ...importes(desempates)])]
  // Otra lectura de la norma: solo si el campo cambia con ella y no ya con
  // un desempate; el oráculo tiene que dar el importe de alguna lectura.
  const deLecturas = [
    ...new Set([...delMotor, ...importes(lecturasNormativas)]),
  ]
  if (deLecturas.length > delMotor.length && porDesempate.length === 0) {
    return deLecturas.includes(esperado)
      ? {
          ...base,
          obtenido,
          estado: "lectura_no_fijada",
          admisibles: deLecturas,
        }
      : { ...base, obtenido, estado: "discrepa", admisibles: deLecturas }
  }
  if (porDesempate.length > 0 || delMotor.length > 1) {
    const delOraculo = porDesempate.length > 0 ? porDesempate : [esperado]
    const admisibles =
      delMotor.length === 1
        ? delOraculo
        : porDesempate.length === 0
          ? delMotor
          : [...new Set([...delOraculo, ...delMotor])]
    if (obtenido === esperado) {
      return { ...base, obtenido, estado: "empate_mitad_arriba", admisibles }
    }
    return delMotor.some((importe) => delOraculo.includes(importe))
      ? { ...base, obtenido, estado: "empate_otro_desempate", admisibles }
      : { ...base, obtenido, estado: "discrepa", admisibles }
  }
  return {
    ...base,
    obtenido,
    estado: obtenido === esperado ? "coincide" : "discrepa",
  }
}

const marcarArrastre = (
  campos: ReadonlyArray<CampoSinDependencias>,
  caso: CasoContraste,
  redondeosIeee754Open?: Readonly<
    Partial<Record<CampoContraste, EvidenciaRedondeoIeee754Open>>
  >
): ReadonlyArray<CampoContrastado> => {
  const divergentes = new Set(
    campos.filter((c) => c.estado === "discrepa").map((c) => c.campo)
  )
  const trazabilidadOpen = caso.trazabilidad
  return campos.map((c) => {
    const delta =
      c.esperado === null || c.obtenido === null
        ? null
        : c.obtenido - c.esperado
    const arrastre =
      c.estado === "discrepa" &&
      DEPENDENCIAS[c.campo].some((d) => divergentes.has(d))
    const evidencia = redondeosIeee754Open?.[c.campo]
    const casillaIntermediaConfirmada =
      evidencia?.casillaIntermedia === undefined ||
      trazabilidadOpen?.casillas[evidencia.casillaIntermedia.numero] ===
        undefined ||
      trazabilidadOpen.casillas[evidencia.casillaIntermedia.numero] ===
        evidencia.casillaIntermedia.centimosOpen
    const esRedondeoOpen =
      trazabilidadOpen !== undefined &&
      c.estado === "discrepa" &&
      !arrastre &&
      delta !== null &&
      Math.abs(delta) === 1 &&
      evidencia !== undefined &&
      evidencia.centimosOpen === c.esperado &&
      casillaIntermediaConfirmada
    return {
      ...c,
      delta,
      arrastre,
      ...(esRedondeoOpen
        ? {
            clasificacion: evidencia.hipotesis,
            evidenciaRedondeo: evidencia,
          }
        : {}),
    }
  })
}

/** Estados sin comparación efectiva: el oráculo no fija el campo o el motor no lo expone. */
const SIN_COMPARACION: ReadonlySet<EstadoCampo> = new Set([
  "sin_oraculo",
  "no_expuesto",
])

const veredictoCampos = (
  campos: ReadonlyArray<CampoContrastado>
): Veredicto => {
  if (campos.some((c) => c.estado === "discrepa")) return "discrepa"
  // Fail-closed: un acierto exige al menos una comparación efectiva.
  if (campos.every((c) => SIN_COMPARACION.has(c.estado))) return "sin_cobertura"
  if (campos.some((c) => c.estado === "lectura_no_fijada"))
    return "lectura_pendiente"
  if (campos.some((c) => c.estado.startsWith("empate")))
    return "empate_pendiente"
  if (campos.some((c) => c.estado === "escenario")) return "condicionado"
  return "coincide"
}

const catalogo = await Effect.runPromise(
  CatalogoNormativo.asEffect().pipe(Effect.provide(CatalogoNormativo.layer))
)

const ejecutarLegacy = (
  caso: Parameters<typeof liquidarIrpfAnual>[0]
):
  | {
      readonly _tag: "Liquidacion"
      readonly liquidacion: LiquidacionIrpfAnualCalculada
    }
  | { readonly _tag: "NoSoportado"; readonly motivo: string }
  | { readonly _tag: "Error"; readonly mensaje: string } => {
  try {
    const resultado = Effect.runSync(
      Effect.result(liquidarIrpfAnual(caso, { modo: "canonico" })).pipe(
        Effect.provideService(CatalogoNormativo, catalogo)
      )
    )
    return Result.isSuccess(resultado)
      ? { _tag: "Liquidacion", liquidacion: resultado.success }
      : { _tag: "NoSoportado", motivo: resultado.failure.motivo }
  } catch (error) {
    return { _tag: "Error", mensaje: String(error) }
  }
}

/** `liquidarIrpfAnual` en modo canónico, a través de `CasoFiscalAnual`. */
export const MOTOR_LEGACY: MotorContraste = {
  nombre: "liquidarIrpfAnual (modo canónico)",
  ejecutar: (caso) => {
    const adaptacion = adaptarCaso(caso)
    if (adaptacion._tag === "Inexpresable") {
      return { _tag: "Inexpresable", motivos: adaptacion.motivos }
    }
    const { sustituciones } = adaptacion
    const salida = ejecutarLegacy(adaptacion.caso)
    switch (salida._tag) {
      case "Liquidacion": {
        const lecturas: Partial<Record<CampoContraste, Centimos>> = {}
        for (const campo of CAMPOS_CONTRASTE) {
          const lectura = LECTURAS[campo]
          if (lectura !== undefined)
            lecturas[campo] = lectura(salida.liquidacion)
        }
        return { _tag: "Liquidacion", sustituciones, lecturas, desempates: [] }
      }
      case "NoSoportado":
        return { _tag: "NoSoportado", sustituciones, motivo: salida.motivo }
      case "Error":
        return { _tag: "Error", sustituciones, mensaje: salida.mensaje }
    }
  },
}

export const contrastarCaso = (
  caso: CasoContraste,
  modelo: Modelo100Ejercicio | undefined,
  motor: MotorContraste = MOTOR_LEGACY
): ResultadoCaso => {
  const comun = {
    id: caso.id,
    ejercicio: caso.ejercicio,
    territorio: caso.territorio,
    categoria: caso.categoria,
    defecto: caso.defecto,
    deducciones: caso.deducciones,
    empates: caso.empates.length,
  }
  const salida = motor.ejecutar(caso)
  if (salida._tag === "Inexpresable") {
    return {
      ...comun,
      veredicto: "inexpresable",
      veredictoHastaCuotaIntegra: "inexpresable",
      sustituciones: [],
      motivos: salida.motivos,
      mensajeMotor: null,
      campos: [],
      origenes: [],
    }
  }
  if (salida._tag !== "Liquidacion") {
    const veredicto =
      salida._tag === "NoSoportado" ? "no_soportado" : "error_motor"
    return {
      ...comun,
      veredicto,
      veredictoHastaCuotaIntegra: veredicto,
      sustituciones: salida.sustituciones,
      motivos: [],
      mensajeMotor:
        salida._tag === "NoSoportado" ? salida.motivo : salida.mensaje,
      campos: [],
      origenes: [],
    }
  }
  // La casilla mostrada es la que Open acreditó, también la de una equivalencia.
  const equivalencias = caso.trazabilidad?.equivalencias ?? {}
  const modeloCaso =
    modelo?.casillas === null || modelo?.casillas === undefined
      ? modelo
      : { ...modelo, casillas: { ...modelo.casillas, ...equivalencias } }
  const porCampo = CAMPOS_CONTRASTE.map((campo) =>
    contrastarCampo(
      caso,
      campo,
      salida.lecturas,
      salida.desempates,
      salida.lecturasNormativas ?? [],
      modeloCaso
    )
  )
  // Si el oráculo no declara empates, una sola liquidación del motor tiene
  // que dar todos sus importes: no vale la 0500 de una y la 0532 de otra.
  const conjunta =
    caso.empates.length > 0 ||
    [
      salida.lecturas,
      ...salida.desempates,
      ...(salida.lecturasNormativas ?? []),
    ].some((l) =>
      porCampo.every(
        (c) =>
          c.esperado === null ||
          c.obtenido === null ||
          l[c.campo] === c.esperado
      )
    )
  const campos = marcarArrastre(
    conjunta
      ? porCampo
      : porCampo.map((c) =>
          c.estado.startsWith("empate") || c.estado === "lectura_no_fijada"
            ? { ...c, estado: "discrepa" as const }
            : c
        ),
    caso,
    salida.redondeosIeee754Open
  )
  return {
    ...comun,
    veredicto: veredictoCampos(campos),
    veredictoHastaCuotaIntegra: veredictoCampos(
      campos.filter((c) => !CAMPOS_TRAS_DEDUCCIONES.has(c.campo))
    ),
    sustituciones: salida.sustituciones,
    motivos: [],
    mensajeMotor: null,
    campos,
    origenes: campos
      .filter((c) => c.estado === "discrepa" && !c.arrastre)
      .map((c) => c.campo),
  }
}

export const contrastarSuite = (
  suite: SuiteContraste,
  motor: MotorContraste = MOTOR_LEGACY
): ReadonlyArray<ResultadoCaso> =>
  suite.casos.map((caso) =>
    contrastarCaso(caso, suite.modelo100[String(caso.ejercicio)], motor)
  )
