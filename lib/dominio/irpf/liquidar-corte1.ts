import { Effect } from "effect"

import { CatalogoNormativo } from "../../catalogo/catalogo-normativo"
import type {
  FechaCivil as FechaCatalogo,
  Gravamen,
  Residencia,
  Sha256,
} from "../../catalogo/esquema"
import type { AnioFiscal } from "../normativa/anio-fiscal"
import type { AportacionesPrevisionSocial } from "./base-imponible/prevision-social"
import type { DiscapacidadFiscal } from "./caso-fiscal-anual"
import {
  calcularCuotaGeneral,
  type CuotaGeneral,
} from "./cuota-general/cuota-general"
import {
  calcularDeduccionCeutaMelilla,
  type DeduccionCeutaMelilla,
  type SituacionCeutaMelilla,
} from "./cuota-general/deduccion-ceuta-melilla"
import {
  type AtribucionAnualidadHijo,
  contarDiasPeriodos,
  type PeriodoAnualidad,
  type PeriodoCivil,
  periodosEquivalentes,
  type RegimenAnualidades,
  regimenAnualidades,
  validarPeriodosEnEjercicio,
} from "./cuota-general/anualidades-alimentos"
import { cuotaLiquidaNoNegativa } from "./cuota-general/fundamentos"
import {
  MODELO_CUOTA_GENERAL,
  type PorGravamen,
} from "./cuota-general/modelo-cuota-general"
import { resolverNormativaCuotaGeneral } from "./cuota-general/normativa-cuota-general"
import {
  calcularCuotasAhorro,
  type CuotasAhorro,
} from "./cuotas/ahorro/cuotas-ahorro"
import { resolverNormativaAhorro } from "./cuotas/ahorro/normativa-ahorro"
import type { ImporteCasilla } from "./cuotas/casilla-modelo-100"
import {
  calcularDeduccionesAutonomicasPorHechos,
  type CircunstanciasAutonomicasCorte1,
  type ResultadoDeduccionesAutonomicas,
} from "./deducciones-autonomicas-aplicadas"
import {
  evaluarDeduccionesAutonomicas2025,
  type DeduccionAutonomica2025Aplicada,
  type SolicitudDeduccionAutonomica2025,
} from "./deducciones-autonomicas-2025"
import {
  aplicarDeduccionesEstatales,
  type LiquidacionDeduccionesEstatales,
} from "./deducciones-estatales/liquidar-deducciones-estatales"
import type { EntradaDeduccionesEstatales } from "./deducciones-estatales/entrada"
import type { PasoDeduccion } from "./deducciones-estatales/traza"
import {
  LiquidacionCorte1NoDeterminada,
  ReglaPendienteCorte1,
  type EtapaCorte1,
} from "./errores-corte1"
import {
  type BasesCorte1,
  componentesRentas,
  type ComponenteRenta,
  type HechosRentasCorte1,
  integrarBases,
  rentasDistintasDelTrabajo,
  rentasEnCeutaMelilla,
} from "./integracion/bases-corte1"
import {
  type AscendienteMinimo,
  calcularMinimoPersonalFamiliar,
  type DescendienteMinimo,
  type MinimoPersonalFamiliarCalculado,
  minimoPorConceptoCentimos,
} from "./minimos/minimo-personal-familiar"
import { fechaCivilDevengo } from "./minimos/normativa-minimos"
import { resolverNormativaTrabajo } from "./trabajo/normativa-trabajo"
import {
  calcularRendimientoTrabajo,
  type HechosRendimientoTrabajo,
  type LecturaTransitoria2018,
  pasosRendimientoTrabajo,
  type RendimientoTrabajoCalculado,
} from "./trabajo/rendimiento-trabajo"
import {
  type Desempate,
  type Devengo,
  esAnterior,
  euros,
  type FechaCivil,
  fechaDevengo,
  type Paso,
  type PasoCuantizado,
} from "./trabajo/traza-normativa"

export {
  LiquidacionCorte1NoDeterminada,
  ReglaPendienteCorte1,
} from "./errores-corte1"
export type { EtapaCorte1 } from "./errores-corte1"

/**
 * Trabajo del contribuyente con los gastos del art. 19.2 tal como constan:
 * la cotización a la Seguridad Social es la real del ejercicio. Las rentas
 * distintas del trabajo que modulan el art. 20 las calcula la liquidación.
 */
export type TrabajoCorte1 = Omit<
  HechosRendimientoTrabajo,
  "ejercicio" | "devengo" | "rentasNoExentasDistintasDelTrabajoCentimos"
> & {
  /**
   * Parte del íntegro con período de generación superior a dos años u
   * obtenida de forma notoriamente irregular que tiene la reducción del art.
   * 18.2 (30 %; 40 % hasta 2014). El Corte 1 no la aplica y no liquida si no
   * es cero.
   */
  readonly irregularConReduccionCentimos: number
  /** Trabajo realizado en Ceuta o Melilla (art. 68.4.3.º). */
  readonly obtenidoEnCeutaMelilla: boolean
}

/** Hijo que percibe las anualidades por alimentos. */
export type PerceptorAnualidades =
  /** Figura en `descendientes` con ese índice: da derecho al mínimo si cumple el art. 58. */
  | {
      readonly _tag: "Descendiente"
      readonly indice: number
      /** Decisión judicial o art. 7.k (por defecto true si se omite). */
      readonly obligacionJudicial?: boolean
      /**
       * Períodos efectivos de convivencia del contribuyente con este hijo en el
       * período impositivo (si se omite, se toma de `descendientes[indice].periodosConvivencia`).
       */
      readonly periodosConvivencia?: ReadonlyArray<PeriodoCivil>
      /** Períodos e importes de anualidades atribuibles fuera de convivencia efectiva. */
      readonly periodosAnualidad?: ReadonlyArray<PeriodoAnualidad>
    }
  /** No figura en `descendientes`: no da derecho al mínimo por descendientes. */
  | {
      readonly _tag: "SinMinimo"
      /** Decisión judicial o art. 7.k (por defecto true si se omite). */
      readonly obligacionJudicial?: boolean
      /** Importe anual atribuible a este hijo cuando hay varios perceptores. */
      readonly importeCentimos?: number
      /** Desglose opcional por períodos dentro del ejercicio. */
      readonly periodosAnualidad?: ReadonlyArray<PeriodoAnualidad>
    }

/**
 * Anualidades por alimentos que el contribuyente satisface a sus hijos por
 * decisión judicial (arts. 64 y 75; desde el 3 de abril de 2025, las del
 * art. 7.k, que siguen incluyendo las fijadas por decisión judicial), con
 * cada hijo que las percibe.
 */
export interface AnualidadesAlimentosHijosCorte1 {
  readonly importeCentimos: number
  readonly perceptores: ReadonlyArray<PerceptorAnualidades>
}

/**
 * Deducciones estatales opcionales (arts. 68, DT 15.ª/18.ª, DA 50.ª/58.ª y
 * ajenas excluyendo art. 68.4, que se calcula exclusivamente desde `ceutaMelilla`).
 */
export type DeduccionesEstatalesCorte1 = Partial<
  Pick<
    EntradaDeduccionesEstatales,
    | "viviendaHabitual"
    | "alquilerViviendaHabitual"
    | "donativos"
    | "empresasNuevaCreacion"
    | "eficienciaEnergetica"
    | "vehiculosElectricos"
    | "ajenas"
  >
>

/**
 * Hechos de una declaración individual del Corte 1: trabajo, capital,
 * ganancias y pérdidas, mínimo personal y familiar y, si procede, la
 * deducción del art. 68.4 y deducciones estatales. Los importes van en céntimos.
 */
export interface HechosCorte1 extends HechosRentasCorte1 {
  readonly ejercicio: AnioFiscal
  readonly residencia: Residencia
  readonly devengo: Devengo
  readonly contribuyente: {
    readonly edad: number
    readonly discapacidad: DiscapacidadFiscal
  }
  readonly trabajo: TrabajoCorte1 | null
  readonly descendientes: ReadonlyArray<DescendienteMinimo>
  readonly ascendientes: ReadonlyArray<AscendienteMinimo>
  /** Aportaciones individuales a sistemas de previsión social (arts. 51 y 52). */
  readonly aportacionesPrevisionSocialCentimos: number
  /**
   * Detalle ampliado de previsión social (instrumentos de empleo, autónomos,
   * excesos pendientes). No puede coexistir con `aportacionesPrevisionSocialCentimos > 0`.
   */
  readonly previsionSocial?: AportacionesPrevisionSocial
  /** Anualidades por alimentos a los hijos (arts. 64 y 75); null si no hay. */
  readonly anualidadesAlimentosHijos: AnualidadesAlimentosHijosCorte1 | null
  /**
   * Supuesto del art. 68.4 que da derecho a la deducción; null sin derecho.
   * Las rentas obtenidas en Ceuta o Melilla se marcan en cada renta.
   */
  readonly ceutaMelilla: SituacionCeutaMelilla | null
  /** Deducciones estatales de la cuota (F11); opcional, por defecto sin ellas. */
  readonly deduccionesEstatales?: DeduccionesEstatalesCorte1
  /** Hechos discriminantes opcionales para deducciones autonómicas (familia numerosa, viudedad, ELA, celiaquía). */
  readonly circunstanciasAutonomicas?: CircunstanciasAutonomicasCorte1
  /**
   * Solicitudes de deducciones autonómicas del catálogo de 2025 (351 fichas del
   * Manual Renta 2025 Parte 2). Solo rige en `ejercicio === 2025`: nunca se
   * extrapola a otros años.
   */
  readonly deduccionesAutonomicas2025?: ReadonlyArray<SolicitudDeduccionAutonomica2025>
}

/**
 * Paso de la traza unificada, en el orden de la liquidación. El detalle
 * completo (referencias, procedencia del catálogo, aplicaciones) está en el
 * resultado de cada etapa.
 */
export interface PasoCorte1 {
  readonly etapa: EtapaCorte1
  readonly id: string
  readonly gravamen: Gravamen | null
  readonly casilla: string | null
  /** Importe consignado; null si es un intermedio que no se redondea. */
  readonly centimos: number | null
  /** Resultado exacto en euros antes del céntimo, si lo hay. */
  readonly exacto: string | null
  /** El céntimo lo decide el desempate al alza, no la aritmética. */
  readonly empateMedioCentimo: boolean
  readonly operacion: string
  /** Preceptos o aplicaciones del catálogo C1 que fijan el paso. */
  readonly fuentes: ReadonlyArray<string>
}

export interface LiquidacionCorte1 {
  readonly hechos: HechosCorte1
  /** Catálogo C1 del que salen todas las escalas y cuantías. */
  readonly catalogo: {
    readonly identidad: Sha256
    readonly corte: FechaCatalogo
  }
  readonly trabajo: RendimientoTrabajoCalculado | null
  readonly bases: BasesCorte1
  readonly minimos: MinimoPersonalFamiliarCalculado
  /**
   * Régimen de las anualidades por alimentos a los hijos: escala separada de
   * los arts. 64 y 75 o, si la ley la excluye, cuota ordinaria; null sin
   * anualidades.
   */
  readonly anualidades: Exclude<
    RegimenAnualidades,
    { readonly _tag: "NoDeterminado" }
  > | null
  readonly cuotaGeneral: CuotaGeneral
  readonly cuotasAhorro: CuotasAhorro
  readonly cuotaIntegra: PorGravamen<ImporteCasilla>
  /** Deducción del art. 68.4; null si los hechos no dan derecho a ella. */
  readonly deduccionCeutaMelilla: Extract<
    DeduccionCeutaMelilla,
    { readonly _tag: "Calculada" }
  > | null
  /** Aplicación unificada de las deducciones estatales (F11) con Ceuta/Melilla en su campo dedicado. */
  readonly deduccionesEstatales: Extract<
    LiquidacionDeduccionesEstatales,
    { readonly _tag: "Aplicada" }
  >
  /** Deducciones autonómicas calculadas desde hechos, territorio y vigencia normativa. */
  readonly deduccionesAutonomicas: ResultadoDeduccionesAutonomicas
  /** Deducciones autonómicas de 2025 aplicadas desde el catálogo de 351 fichas. */
  readonly deduccionesAutonomicas2025: ReadonlyArray<DeduccionAutonomica2025Aplicada>
  readonly cuotaLiquida: PorGravamen<ImporteCasilla>
  readonly cuotaLiquidaTotalCentimos: number
  readonly pasos: ReadonlyArray<PasoCorte1>
  /** Pasos cuyo céntimo decide el desempate de medio céntimo. */
  readonly empates: ReadonlyArray<PasoCorte1>
  /**
   * La misma liquidación con cada redondeo que la norma no fija resuelto de
   * otra forma; vacía si ninguno cambia un paso. Los importes que difieren
   * entre la principal y una alternativa no son únicos.
   */
  readonly alternativas: ReadonlyArray<AlternativaCorte1>
}

/**
 * Redondeos que ni la ley ni el Modelo 100 fijan. La liquidación principal
 * sube el medio céntimo exacto (`POLITICA_CUANTIZACION_CASILLA`) y lee la
 * reducción de 2018 sin redondeos intermedios.
 */
export interface RedondeoCorte1 {
  /** Céntimo de cada medio céntimo exacto, en el trabajo y en las casillas. */
  readonly desempate: Desempate
  /** Lectura de la reducción mixta de la DA 47.ª.1 LIRPF en 2018. */
  readonly transitoria2018: LecturaTransitoria2018
}

export interface AlternativaCorte1 {
  readonly redondeo: RedondeoCorte1
  readonly liquidacion: LiquidacionCorte1
}

const REDONDEO_PRINCIPAL: RedondeoCorte1 = {
  desempate: "mitadArriba",
  transitoria2018: "exacta",
}

const GRAVAMENES: ReadonlyArray<Gravamen> = ["estatal", "autonomico"]

const fechaTexto = ({ anio, mes, dia }: FechaCivil) =>
  `${String(dia).padStart(2, "0")}-${String(mes).padStart(2, "0")}-${anio}`

/**
 * Los hechos pertenecen al período impositivo (arts. 12 y 13): el
 * fallecimiento que adelanta el devengo es del propio ejercicio, y cada
 * transmisión con fechas se produce entre el 1 de enero y el devengo, después
 * de la adquisición, porque la ganancia o pérdida se imputa al período en que
 * se altera el patrimonio (art. 14.1.c).
 */
const validarPeriodo = (
  hechos: HechosCorte1
): Effect.Effect<void, LiquidacionCorte1NoDeterminada> => {
  const { ejercicio, devengo } = hechos
  const rechazar = (
    motivo: LiquidacionCorte1NoDeterminada["motivo"],
    detalle: string
  ) =>
    Effect.fail(
      new LiquidacionCorte1NoDeterminada({ etapa: "hechos", motivo, detalle })
    )
  if (devengo._tag === "Fallecimiento" && devengo.fecha.anio !== ejercicio) {
    return rechazar(
      "DevengoFueraDelEjercicio",
      `Fallecimiento el ${fechaTexto(devengo.fecha)} declarado en el ejercicio ${ejercicio}: el devengo anticipado (arts. 12.2 y 13) cae dentro del período impositivo.`
    )
  }
  const inicio = { anio: ejercicio, mes: 1, dia: 1 }
  const fin = fechaDevengo(ejercicio, devengo)
  for (const [i, t] of hechos.transmisiones.entries()) {
    if (t.antiguedad._tag !== "Fechas") continue
    const { adquisicion, transmision } = t.antiguedad
    if (esAnterior(transmision, adquisicion)) {
      return rechazar(
        "HechosContradictorios",
        `transmision.${i}: transmitido el ${fechaTexto(transmision)}, antes de su adquisición el ${fechaTexto(adquisicion)}.`
      )
    }
    if (esAnterior(transmision, inicio) || esAnterior(fin, transmision)) {
      return rechazar(
        "TransmisionFueraDelPeriodo",
        `transmision.${i}: transmitido el ${fechaTexto(transmision)}, fuera del período impositivo del ${fechaTexto(inicio)} al ${fechaTexto(fin)}; la ganancia o pérdida es del período en que se altera el patrimonio (art. 14.1.c), y el Corte 1 no aplica las reglas especiales de imputación del art. 14.2.`
      )
    }
  }
  const devengoIso = fechaCivilDevengo(ejercicio, devengo)
  for (const [i, d] of hechos.descendientes.entries()) {
    if (d.periodosConvivencia === undefined) continue
    const errorPeriodos = validarPeriodosEnEjercicio(
      d.periodosConvivencia,
      devengoIso,
      `descendiente.${i}.periodosConvivencia`
    )
    if (errorPeriodos !== null) {
      return rechazar("HechosContradictorios", errorPeriodos)
    }
    if (d.convive && d.periodosConvivencia.length === 0) {
      return rechazar(
        "HechosContradictorios",
        `descendiente.${i}: convive es true pero periodosConvivencia está vacío.`
      )
    }
    if (!d.convive && d.periodosConvivencia.length > 0) {
      return rechazar(
        "HechosContradictorios",
        `descendiente.${i}: convive es false pero se declaran períodos de convivencia efectiva.`
      )
    }
  }
  return Effect.void
}

/**
 * Las anualidades declaradas tienen importe y algún hijo que las percibe, y
 * cada perceptor que figura entre los descendientes es uno distinto.
 */
const validarAnualidades = (
  hechos: HechosCorte1
): Effect.Effect<void, LiquidacionCorte1NoDeterminada> => {
  const anualidades = hechos.anualidadesAlimentosHijos
  if (anualidades === null) return Effect.void
  const devengoIso = fechaCivilDevengo(hechos.ejercicio, hechos.devengo)
  const indices = anualidades.perceptores.flatMap((p) =>
    p._tag === "Descendiente" ? [p.indice] : []
  )
  const total = hechos.descendientes.length
  const fuera = indices.find((i) => !Number.isInteger(i) || i < 0 || i >= total)
  let contradiccion =
    anualidades.importeCentimos <= 0
      ? `${euros(anualidades.importeCentimos)} €; sin anualidades el hecho es null.`
      : anualidades.perceptores.length === 0
        ? "ningún hijo las percibe."
        : fuera !== undefined
          ? `el perceptor ${fuera} no está entre los ${total} descendientes.`
          : new Set(indices).size < indices.length
            ? "el mismo descendiente figura dos veces como perceptor."
            : null

  if (contradiccion === null) {
    let sumaAtribuida = 0n
    for (const [idx, p] of anualidades.perceptores.entries()) {
      if (p._tag === "Descendiente" && p.periodosConvivencia !== undefined) {
        const errConv = validarPeriodosEnEjercicio(
          p.periodosConvivencia,
          devengoIso,
          `perceptor[${idx}].periodosConvivencia`
        )
        if (errConv !== null) {
          contradiccion = errConv
          break
        }
        const desc = hechos.descendientes[p.indice]!
        if (desc.convive && p.periodosConvivencia.length === 0) {
          contradiccion = `perceptor[${idx}].periodosConvivencia: vacío con descendiente ${p.indice} que convive.`
          break
        }
        if (!desc.convive && p.periodosConvivencia.length > 0) {
          contradiccion = `perceptor[${idx}].periodosConvivencia: declara convivencia pero descendiente ${p.indice} no convive.`
          break
        }
        if (
          desc.periodosConvivencia !== undefined &&
          !periodosEquivalentes(desc.periodosConvivencia, p.periodosConvivencia)
        ) {
          contradiccion = `perceptor[${idx}].periodosConvivencia contradice descendiente[${p.indice}].periodosConvivencia (no se permite que prevalezca un calendario menor).`
          break
        }
      }
      if (p.periodosAnualidad !== undefined) {
        const errAnual = validarPeriodosEnEjercicio(
          p.periodosAnualidad,
          devengoIso,
          `perceptor[${idx}].periodosAnualidad`
        )
        if (errAnual !== null) {
          contradiccion = errAnual
          break
        }
        for (const periodo of p.periodosAnualidad) {
          if (
            !Number.isInteger(periodo.importeCentimos) ||
            periodo.importeCentimos <= 0
          ) {
            contradiccion = `perceptor[${idx}].periodosAnualidad: el importe debe ser un entero positivo de céntimos.`
            break
          }
          sumaAtribuida += BigInt(periodo.importeCentimos)
        }
        if (contradiccion !== null) break
      } else if (p._tag === "SinMinimo" && p.importeCentimos !== undefined) {
        if (!Number.isInteger(p.importeCentimos) || p.importeCentimos <= 0) {
          contradiccion = `perceptor[${idx}].importeCentimos: el importe debe ser un entero positivo de céntimos.`
          break
        }
        sumaAtribuida += BigInt(p.importeCentimos)
      }
    }
    if (
      contradiccion === null &&
      sumaAtribuida > BigInt(anualidades.importeCentimos)
    ) {
      contradiccion = `la suma atribuida por hijo (${euros(Number(sumaAtribuida))} €) supera las anualidades declaradas (${euros(anualidades.importeCentimos)} €).`
    }
  }

  return contradiccion === null
    ? Effect.void
    : Effect.fail(
        new LiquidacionCorte1NoDeterminada({
          etapa: "hechos",
          motivo: "HechosContradictorios",
          detalle: `anualidades: ${contradiccion}`,
        })
      )
}

/**
 * Régimen de las anualidades por alimentos a los hijos. Un descendiente
 * perceptor da derecho al mínimo por descendientes si el cálculo del mínimo
 * no lo excluye (art. 58); un perceptor que no figura entre los
 * descendientes no lo da.
 */
const regimenDeAnualidades = (
  hechos: HechosCorte1,
  devengo: string,
  bases: BasesCorte1,
  minimos: MinimoPersonalFamiliarCalculado
): Effect.Effect<
  LiquidacionCorte1["anualidades"],
  LiquidacionCorte1NoDeterminada
> => {
  const anualidades = hechos.anualidadesAlimentosHijos
  if (anualidades === null) return Effect.succeed(null)
  const excluidos = new Set(
    minimos.exclusiones.flatMap((e) =>
      e.familiar === "descendiente" ? [e.indice] : []
    )
  )
  const tieneDetalle = anualidades.perceptores.some(
    (p) =>
      p.obligacionJudicial !== undefined ||
      p.periodosAnualidad !== undefined ||
      (p._tag === "Descendiente" &&
        (p.periodosConvivencia !== undefined ||
          hechos.descendientes[p.indice]?.periodosConvivencia !== undefined)) ||
      (p._tag === "SinMinimo" && p.importeCentimos !== undefined)
  )
  const atribucionPorHijo: ReadonlyArray<AtribucionAnualidadHijo> | undefined =
    tieneDetalle
      ? anualidades.perceptores.map((p): AtribucionAnualidadHijo => {
          if (p._tag === "Descendiente") {
            const conDerechoAlMinimo = !excluidos.has(p.indice)
            const periodosConvivencia =
              p.periodosConvivencia ??
              hechos.descendientes[p.indice]?.periodosConvivencia
            return {
              conDerechoAlMinimo,
              obligacionJudicial: p.obligacionJudicial ?? true,
              ...(periodosConvivencia === undefined
                ? {}
                : { periodosConvivencia }),
              ...(p.periodosAnualidad === undefined
                ? {}
                : { periodosAnualidad: p.periodosAnualidad }),
            }
          }
          return {
            conDerechoAlMinimo: false,
            obligacionJudicial: p.obligacionJudicial ?? true,
            ...(p.importeCentimos === undefined
              ? {}
              : { importeCentimos: p.importeCentimos }),
            ...(p.periodosAnualidad === undefined
              ? {}
              : { periodosAnualidad: p.periodosAnualidad }),
          }
        })
      : undefined
  const regimen = regimenAnualidades({
    devengo,
    importeCentimos: anualidades.importeCentimos,
    baseLiquidableGeneralCentimos: bases.baseLiquidableGeneralSometidaAGravamen,
    perceptoresConDerechoAlMinimo: anualidades.perceptores.map(
      (p) => p._tag === "Descendiente" && !excluidos.has(p.indice)
    ),
    ...(atribucionPorHijo === undefined ? {} : { atribucionPorHijo }),
  })
  return regimen._tag === "NoDeterminado"
    ? Effect.fail(
        new LiquidacionCorte1NoDeterminada({
          etapa: "cuota-general",
          motivo: "AnualidadesConMinimoPorDescendientes",
          detalle: regimen.detalle,
        })
      )
    : Effect.succeed(regimen)
}

const pasosAnualidades = (
  regimen: LiquidacionCorte1["anualidades"]
): ReadonlyArray<PasoCorte1> =>
  regimen?._tag === "NoAplicable"
    ? [
        {
          etapa: "cuota-general",
          id: "anualidades.cuota-ordinaria",
          gravamen: null,
          casilla: null,
          centimos: regimen.importeCentimos,
          exacto: null,
          empateMedioCentimo: false,
          operacion: regimen.detalle,
          fuentes: GRAVAMENES.map(
            (g) =>
              `${regimen.fundamentos[g].precepto} (${regimen.fundamentos[g].redaccion})`
          ),
        },
      ]
    : []

const trabajoCalculado = (
  hechos: HechosRendimientoTrabajo,
  redondeo: RedondeoCorte1
): Effect.Effect<RendimientoTrabajoCalculado, LiquidacionCorte1NoDeterminada> =>
  Effect.suspend(() => {
    try {
      return Effect.succeed(
        calcularRendimientoTrabajo(
          hechos,
          redondeo.desempate,
          redondeo.transitoria2018
        )
      )
    } catch (error) {
      // Hechos contradictorios (art. 11.2 RIRPF, DT 6.ª): fallo tipado. Otro
      // error es un defecto del programa y se propaga como tal.
      if (error instanceof RangeError) {
        return Effect.fail(
          new LiquidacionCorte1NoDeterminada({
            etapa: "trabajo",
            motivo: "HechosContradictorios",
            detalle: error.message,
          })
        )
      }
      throw error
    }
  })

/**
 * Rendimiento del trabajo con cada lectura de las rentas distintas del
 * trabajo del art. 20. Si la reducción cambia entre lecturas, no se liquida.
 */
const rendimientoTrabajo = Effect.fnUntraced(function* (
  hechos: HechosCorte1,
  trabajo: TrabajoCorte1,
  rentas: ReadonlyArray<ComponenteRenta>,
  redondeo: RedondeoCorte1
) {
  if (trabajo.irregularConReduccionCentimos > 0) {
    return yield* new ReglaPendienteCorte1({
      etapa: "trabajo",
      regla: "ReduccionRendimientosIrregulares",
      detalle: `${euros(trabajo.irregularConReduccionCentimos)} € de rendimientos del trabajo con período de generación superior a dos años u obtenidos de forma notoriamente irregular tienen la reducción del art. 18.2 (30 %; 40 % hasta 2014), que el Corte 1 no aplica.`,
    })
  }
  const devengoCatalogo = fechaCivilDevengo(hechos.ejercicio, hechos.devengo)
  yield* resolverNormativaTrabajo({
    residencia: hechos.residencia,
    devengo: devengoCatalogo,
  })
  const lecturas = rentasDistintasDelTrabajo(rentas)
  const calculos = yield* Effect.forEach(lecturas, (otras) =>
    trabajoCalculado(
      {
        rendimientoIntegroCentimos: trabajo.rendimientoIntegroCentimos,
        gastos: trabajo.gastos,
        movilidadGeografica: trabajo.movilidadGeografica,
        discapacidadTrabajadorActivo: trabajo.discapacidadTrabajadorActivo,
        atribucionIncrementos: trabajo.atribucionIncrementos,
        prolongacionActividadLaboral: trabajo.prolongacionActividadLaboral,
        ejercicio: hechos.ejercicio,
        devengo: hechos.devengo,
        rentasNoExentasDistintasDelTrabajoCentimos: otras,
      },
      redondeo
    )
  )
  const reducciones = new Set(
    calculos.map((c) => c.reduccion.aplicada.centimos)
  )
  if (reducciones.size > 1) {
    return yield* new LiquidacionCorte1NoDeterminada({
      etapa: "trabajo",
      motivo: "RentasDistintasDelTrabajo",
      detalle: `La reducción del art. 20 depende de si las ganancias patrimoniales o las rentas negativas cuentan como rentas distintas del trabajo (${lecturas.map(euros).join(" / ")} €), y la ley no lo fija.`,
    })
  }
  return calculos[0]!
})

const fuentesDeReferencias = (
  referencias: ReadonlyArray<{ readonly cita: string }>
) => [...new Set(referencias.map((r) => r.cita))]

const esCuantizado = (paso: Paso): paso is PasoCuantizado =>
  "exacto" in paso && "empateMedioCentimo" in paso

const pasosTrabajo = (
  trabajo: RendimientoTrabajoCalculado
): ReadonlyArray<PasoCorte1> =>
  pasosRendimientoTrabajo(trabajo).map(([id, p]) => ({
    etapa: "trabajo",
    id,
    gravamen: null,
    casilla: null,
    centimos: p.centimos,
    exacto: esCuantizado(p) ? p.exacto.toFixed() : null,
    empateMedioCentimo: esCuantizado(p) && p.empateMedioCentimo,
    operacion: p.operacion,
    fuentes: fuentesDeReferencias(p.referencias),
  }))

const pasosIntegracion = (bases: BasesCorte1): ReadonlyArray<PasoCorte1> =>
  bases.pasos.map((p) => ({
    etapa: "integracion",
    id: p.id,
    gravamen: null,
    casilla: null,
    centimos: p.centimos,
    exacto: p.exacto?.toFixed() ?? null,
    empateMedioCentimo: p.empateMedioCentimo,
    operacion: p.operacion,
    fuentes:
      p.fuentes ?? p.fundamentos.map((f) => `${f.precepto} (${f.redaccion})`),
  }))

const pasosMinimos = (
  minimos: MinimoPersonalFamiliarCalculado
): ReadonlyArray<PasoCorte1> =>
  GRAVAMENES.flatMap((gravamen) => {
    const parte = minimos[gravamen]
    const aplicacion = `catálogo C1: ${parte.cuantias.aplicacion}`
    return [
      ...parte.sumandos.map(
        (s): PasoCorte1 => ({
          etapa: "minimos",
          id: `minimo.${s.concepto}`,
          gravamen,
          casilla: null,
          centimos: null,
          exacto: s.exacto.toFixed(),
          empateMedioCentimo: false,
          operacion: s.operacion,
          fuentes: [
            ...new Set([
              ...s.cuantias.map(
                (c) => `catálogo C1: ${c.aplicacion} (${c.concepto})`
              ),
              ...s.referencias.map((r) => r.cita),
            ]),
          ],
        })
      ),
      {
        etapa: "minimos",
        id: "minimo.total",
        gravamen,
        casilla: null,
        centimos: parte.total.centimos,
        exacto: parte.total.exacto.toFixed(),
        empateMedioCentimo: parte.total.empateMedioCentimo,
        operacion: parte.total.operacion,
        fuentes: [aplicacion, ...fuentesDeReferencias(parte.total.referencias)],
      },
      ...(["general", "ahorro", "sinAplicar"] as const).map(
        (destino): PasoCorte1 => ({
          etapa: "minimos",
          id: `minimo.reparto.${destino}`,
          gravamen,
          casilla: null,
          centimos: parte.reparto[destino].centimos,
          exacto: null,
          empateMedioCentimo: false,
          operacion: parte.reparto[destino].operacion,
          fuentes: fuentesDeReferencias(parte.reparto[destino].referencias),
        })
      ),
    ]
  })

const pasosCuotaGeneral = (cuota: CuotaGeneral): ReadonlyArray<PasoCorte1> =>
  cuota.pasos.map((p) => ({
    etapa: "cuota-general",
    id: p.id,
    gravamen: p.gravamen,
    casilla: p.casilla,
    centimos: p.centimos,
    exacto: p.exacto?.toFixed() ?? null,
    empateMedioCentimo: p.empateMedioCentimo,
    operacion: p.operacion,
    fuentes:
      p.fuente._tag === "Escala"
        ? [`catálogo C1: ${p.fuente.escala.aplicacion.id}`]
        : p.fuente._tag === "Precepto"
          ? [
              `${p.fuente.fundamento.precepto} (${p.fuente.fundamento.redaccion})`,
            ]
          : [],
  }))

const pasosCuotasAhorro = (cuotas: CuotasAhorro): ReadonlyArray<PasoCorte1> =>
  GRAVAMENES.flatMap((gravamen) => {
    const parte = cuotas[gravamen]
    const aplicaciones = [
      ...parte.sumandos,
      ...(parte.minoracion === null ? [] : [parte.minoracion]),
    ]
    return [
      {
        etapa: "cuota-ahorro",
        id: "minimo-ahorro",
        gravamen,
        casilla: parte.minimoAhorro.casilla,
        centimos: parte.minimoAhorro.centimos,
        exacto: null,
        empateMedioCentimo: false,
        operacion:
          "parte del mínimo que la base general no absorbe, limitada a la base del ahorro",
        fuentes: [cuotas.normativa.fuente.titulo],
      },
      ...aplicaciones.map(
        (a, i): PasoCorte1 => ({
          etapa: "cuota-ahorro",
          id:
            a === parte.minoracion
              ? "escala-sobre-minimo"
              : i === 0
                ? "escala-sobre-base"
                : "complemento-sobre-base",
          gravamen,
          casilla: a.casilla,
          centimos: a.centimos,
          exacto: a.exacto.toFixed(),
          empateMedioCentimo: a.empateMedioCentimo,
          operacion: `Escala ${a.escala.regla.id}, segmento ${a.segmento + 1}, sobre ${euros(a.base.centimos)}`,
          fuentes: [`catálogo C1: ${a.escala.aplicacion}`],
        })
      ),
      {
        etapa: "cuota-ahorro",
        id: "cuota-ahorro",
        gravamen,
        casilla: parte.cuota.casilla,
        centimos: parte.cuota.centimos,
        exacto: null,
        empateMedioCentimo: false,
        operacion: `${aplicaciones
          .filter((a) => a !== parte.minoracion)
          .map((a) => euros(a.centimos))
          .join(
            " + "
          )}${parte.minoracion === null ? "" : ` − ${euros(parte.minoracion.centimos)}`}`,
        fuentes: [cuotas.normativa.fuente.titulo],
      },
    ]
  })

const pasosCeutaMelilla = (
  deduccion: Extract<DeduccionCeutaMelilla, { readonly _tag: "Calculada" }>
): ReadonlyArray<PasoCorte1> =>
  deduccion.pasos.map((p) => ({
    etapa: "deduccion-ceuta-melilla",
    id: p.id,
    gravamen: p.gravamen,
    casilla: p.casilla,
    centimos: p.centimos,
    exacto: p.exacto?.toFixed() ?? null,
    empateMedioCentimo: p.empateMedioCentimo,
    operacion: p.operacion,
    fuentes:
      p.fuente._tag === "Precepto"
        ? [`${p.fuente.fundamento.precepto} (${p.fuente.fundamento.redaccion})`]
        : [],
  }))

const pasosDeduccionesEstatales = (
  pasos: ReadonlyArray<PasoDeduccion>
): ReadonlyArray<PasoCorte1> =>
  pasos.map((p) => ({
    etapa: "deducciones-estatales",
    id: p.id,
    gravamen: null,
    casilla: null,
    centimos: null,
    exacto: p.resultado,
    empateMedioCentimo: false,
    operacion: p.formula,
    fuentes: [
      ...new Set(
        p.evidencias.map(
          (e) =>
            `${e.localizador.norma} ${e.localizador.bloque} (${e.localizador.redaccion ?? p.vigencia.redaccion})`
        )
      ),
    ],
  }))

const pasosDeduccionesAutonomicas = (
  resultado: ResultadoDeduccionesAutonomicas
): ReadonlyArray<PasoCorte1> =>
  resultado.deducciones.map((d) => ({
    etapa: "deducciones-autonomicas",
    id: `deduccion-autonomica.${d.id}`,
    gravamen: "autonomico",
    casilla: null,
    centimos: d.derechoCentimos,
    exacto: null,
    empateMedioCentimo: false,
    operacion: d.operacion,
    fuentes: [`${d.evidencia.precepto} (${d.evidencia.redaccion})`],
  }))

const deduccionCeutaMelilla = Effect.fnUntraced(function* (
  hechos: HechosCorte1,
  situacion: SituacionCeutaMelilla,
  bases: BasesCorte1,
  cuotaGeneral: CuotaGeneral,
  cuotasAhorro: CuotasAhorro,
  desempate: Desempate
) {
  const enCiudad = yield* rentasEnCeutaMelilla(bases, situacion)
  const deduccion = calcularDeduccionCeutaMelilla(
    {
      ejercicio: hechos.ejercicio,
      situacion,
      bases: {
        general: {
          baseLiquidableCentimos: bases.baseLiquidableGeneralSometidaAGravamen,
          cuota: {
            estatal: cuotaGeneral.estatal.cuota.centimos,
            autonomico: cuotaGeneral.autonomico.cuota.centimos,
          },
          enCiudadCentimos: enCiudad.general,
        },
        ahorro: {
          baseLiquidableCentimos: bases.baseLiquidableAhorro,
          cuota: {
            estatal: cuotasAhorro.estatal.cuota.centimos,
            autonomico: cuotasAhorro.autonomico.cuota.centimos,
          },
          enCiudadCentimos: enCiudad.ahorro,
        },
      },
    },
    desempate
  )
  if (deduccion._tag === "Pendiente") {
    return yield* new LiquidacionCorte1NoDeterminada({
      etapa: "deduccion-ceuta-melilla",
      motivo: "DeduccionCeutaMelilla",
      detalle: deduccion.motivo,
    })
  }
  return deduccion
})

/**
 * Liquidación con una resolución dada de los redondeos que la norma no fija.
 * `rentasCalificadas` son rentas que otro corte ya ha calificado; se
 * integran después de las del Corte 1.
 */
const liquidarConDesempate = Effect.fn("LiquidacionCorte1.desempate")(
  function* (
    hechos: HechosCorte1,
    redondeo: RedondeoCorte1,
    rentasCalificadas: ReadonlyArray<ComponenteRenta>
  ) {
    const catalogo = yield* CatalogoNormativo
    const { ejercicio, residencia } = hechos
    const devengo = fechaCivilDevengo(ejercicio, hechos.devengo)

    const rentas = [
      ...(yield* componentesRentas(ejercicio, hechos)),
      ...rentasCalificadas,
    ]
    const trabajo =
      hechos.trabajo === null
        ? null
        : yield* rendimientoTrabajo(hechos, hechos.trabajo, rentas, redondeo)

    if (
      hechos.aportacionesPrevisionSocialCentimos < 0 ||
      (hechos.aportacionesPrevisionSocialCentimos > 0 &&
        hechos.previsionSocial !== undefined)
    ) {
      return yield* new LiquidacionCorte1NoDeterminada({
        etapa: "integracion",
        motivo: "HechosContradictorios",
        detalle:
          hechos.aportacionesPrevisionSocialCentimos < 0
            ? "Las aportaciones a sistemas de previsión social no pueden ser negativas."
            : "Las aportaciones a previsión social llegan a la vez en `aportacionesPrevisionSocialCentimos` y en `previsionSocial`; se reducirían dos veces.",
      })
    }
    const mayorDe50Anios = hechos.contribuyente.edad > 50
    if (
      hechos.previsionSocial?.mayorDe50Anios !== undefined &&
      hechos.previsionSocial.mayorDe50Anios !== mayorDe50Anios
    ) {
      return yield* new LiquidacionCorte1NoDeterminada({
        etapa: "integracion",
        motivo: "HechosContradictorios",
        detalle: `previsionSocial.mayorDe50Anios (${String(hechos.previsionSocial.mayorDe50Anios)}) contradice la edad del contribuyente (${hechos.contribuyente.edad} años).`,
      })
    }
    const tieneExcesosPrevisionPendientes =
      (hechos.pendientesBases?.excesosPrevisionSocial?.declarante?.length ??
        0) > 0
    const previsionSocial: AportacionesPrevisionSocial | undefined =
      hechos.previsionSocial !== undefined
        ? { ...hechos.previsionSocial, mayorDe50Anios }
        : hechos.aportacionesPrevisionSocialCentimos > 0 ||
            tieneExcesosPrevisionPendientes
          ? {
              aportacionesPropiasCentimos:
                hechos.aportacionesPrevisionSocialCentimos,
              mayorDe50Anios,
            }
          : undefined
    const bases = yield* integrarBases(
      ejercicio,
      rentas,
      trabajo === null || hechos.trabajo === null
        ? null
        : {
            concepto: "trabajo",
            base: "general",
            clase: "rendimiento",
            centimos: trabajo.rendimientoNetoReducido.centimos,
            rendimientoNetoSinReduccionCentimos:
              trabajo.rendimientoNeto.centimos,
            obtenidaEnCeutaMelilla: hechos.trabajo.obtenidoEnCeutaMelilla,
            parrafoCeutaMelilla: "a",
            pasos: [],
          },
      hechos.saldosPendientesGananciasAhorro,
      hechos.pendientesBases === undefined && previsionSocial === undefined
        ? undefined
        : {
            ...(hechos.pendientesBases === undefined
              ? {}
              : { pendientes: hechos.pendientesBases }),
            ...(previsionSocial === undefined ? {} : { previsionSocial }),
          }
    )

    const minimos = yield* calcularMinimoPersonalFamiliar({
      ejercicio,
      residencia,
      devengo: hechos.devengo,
      contribuyente: hechos.contribuyente,
      descendientes: hechos.descendientes,
      ascendientes: hechos.ascendientes,
      basesLiquidables: {
        generalCentimos: bases.baseLiquidableGeneralSometidaAGravamen,
        ahorroCentimos: bases.baseLiquidableAhorro,
      },
    })

    const anualidades = yield* regimenDeAnualidades(
      hechos,
      devengo,
      bases,
      minimos
    )
    const normativaGeneral = yield* resolverNormativaCuotaGeneral({
      residencia,
      devengo,
    })
    const cuotaGeneral = yield* calcularCuotaGeneral(
      normativaGeneral,
      {
        baseLiquidableGeneralCentimos:
          bases.baseLiquidableGeneralSometidaAGravamen,
        minimoPersonalYFamiliarCentimos:
          minimos.minimoPersonalYFamiliarCentimos,
        anualidades:
          anualidades?._tag === "EscalaSeparada" ? anualidades : null,
      },
      redondeo.desempate
    )
    const normativaAhorro = yield* resolverNormativaAhorro({
      residencia,
      devengo,
    })
    const cuotasAhorro = calcularCuotasAhorro(
      normativaAhorro,
      {
        baseLiquidableGeneralCentimos:
          bases.baseLiquidableGeneralSometidaAGravamen,
        baseLiquidableAhorroCentimos: bases.baseLiquidableAhorro,
        minimoPersonalYFamiliarCentimos:
          minimos.minimoPersonalYFamiliarCentimos,
      },
      redondeo.desempate
    )

    const modelo = MODELO_CUOTA_GENERAL[ejercicio]
    const cuotaIntegra = (gravamen: Gravamen): ImporteCasilla => ({
      casilla:
        modelo._tag === "ModeloPublicado"
          ? modelo.casillas.cuotaIntegra[gravamen]
          : null,
      centimos:
        cuotaGeneral[gravamen].cuota.centimos +
        cuotasAhorro[gravamen].cuota.centimos,
    })
    const integra = {
      estatal: cuotaIntegra("estatal"),
      autonomico: cuotaIntegra("autonomico"),
    }

    const deduccion =
      hechos.ceutaMelilla === null
        ? null
        : yield* deduccionCeutaMelilla(
            hechos,
            hechos.ceutaMelilla,
            bases,
            cuotaGeneral,
            cuotasAhorro,
            redondeo.desempate
          )
    const deduccionesEntrada = hechos.deduccionesEstatales
    if (
      deduccion !== null &&
      ((deduccionesEntrada?.ajenas?.articulo68EstatalCentimos ?? 0) !== 0 ||
        (deduccionesEntrada?.ajenas?.articulo68AutonomicaCentimos ?? 0) !== 0)
    ) {
      return yield* new LiquidacionCorte1NoDeterminada({
        etapa: "deducciones-estatales",
        motivo: "HechosContradictorios",
        detalle:
          "Con deducción por Ceuta y Melilla (art. 68.4) activa no pueden sumarse importes genéricos en `deduccionesEstatales.ajenas.articulo68*`: el art. 68.4 entra una única vez por su campo dedicado `ceutaYMelilla`.",
      })
    }
    for (const [i, d] of hechos.descendientes.entries()) {
      if (
        d.periodosConvivencia !== undefined &&
        d.diasConvivencia !== undefined
      ) {
        const diasCalendario = contarDiasPeriodos(d.periodosConvivencia)
        if (d.diasConvivencia !== diasCalendario) {
          return yield* new LiquidacionCorte1NoDeterminada({
            etapa: "minimos",
            motivo: "HechosContradictorios",
            detalle: `Descendiente ${i}: \`diasConvivencia\` (${d.diasConvivencia}) contradice el calendario efectivo de \`periodosConvivencia\` (${diasCalendario} días).`,
          })
        }
      }
    }
    const deduccionesAutonomicas = calcularDeduccionesAutonomicasPorHechos({
      ejercicio,
      residencia,
      baseImponibleGeneralCentimos: bases.baseImponibleGeneral,
      baseImponibleAhorroCentimos: bases.baseImponibleAhorro,
      descendientes: hechos.descendientes,
      ascendientes: hechos.ascendientes,
      exclusionesMinimos: minimos.exclusiones,
      cuotaIntegraAutonomicaCentimos: integra.autonomico.centimos,
      ejercicioProvisional: `${ejercicio}-12-31` > catalogo.corte,
      ...(hechos.circunstanciasAutonomicas === undefined
        ? {}
        : { circunstanciasAutonomicas: hechos.circunstanciasAutonomicas }),
    })
    if (
      deduccionesAutonomicas.derechoTotalCentimos > 0 &&
      (deduccionesEntrada?.ajenas?.autonomicasCentimos ?? 0) > 0
    ) {
      return yield* new LiquidacionCorte1NoDeterminada({
        etapa: "deducciones-estatales",
        motivo: "HechosContradictorios",
        detalle:
          "Con deducciones autonómicas calculadas desde hechos no pueden sumarse importes genéricos en `deduccionesEstatales.ajenas.autonomicasCentimos`: evita duplicar la misma deducción autonómica.",
      })
    }
    const conAutonomicas = (autonomicasCentimos: number) =>
      aplicarDeduccionesEstatales({
        ejercicio,
        bases: {
          imponibleGeneralCentimos: bases.baseImponibleGeneral,
          imponibleAhorroCentimos: bases.baseImponibleAhorro,
          liquidableGeneralCentimos:
            bases.baseLiquidableGeneralSometidaAGravamen,
          liquidableAhorroCentimos: bases.baseLiquidableAhorro,
        },
        cuotasIntegras: {
          estatalCentimos: integra.estatal.centimos,
          autonomicaCentimos: integra.autonomico.centimos,
        },
        viviendaHabitual: deduccionesEntrada?.viviendaHabitual ?? null,
        alquilerViviendaHabitual:
          deduccionesEntrada?.alquilerViviendaHabitual ?? null,
        donativos: deduccionesEntrada?.donativos ?? null,
        empresasNuevaCreacion: deduccionesEntrada?.empresasNuevaCreacion ?? [],
        eficienciaEnergetica: deduccionesEntrada?.eficienciaEnergetica ?? null,
        vehiculosElectricos: deduccionesEntrada?.vehiculosElectricos ?? null,
        ...(deduccion === null
          ? {}
          : {
              ceutaYMelilla: {
                estatalCentimos: deduccion.parte.estatal.centimos,
                autonomicaCentimos: deduccion.parte.autonomico.centimos,
              },
            }),
        ajenas: {
          articulo68EstatalCentimos:
            deduccionesEntrada?.ajenas?.articulo68EstatalCentimos ?? 0,
          articulo68AutonomicaCentimos:
            deduccionesEntrada?.ajenas?.articulo68AutonomicaCentimos ?? 0,
          autonomicasCentimos,
        },
      })
    const incompletas = ({
      causas,
    }: Extract<LiquidacionDeduccionesEstatales, { _tag: "Incompleta" }>) =>
      new LiquidacionCorte1NoDeterminada({
        etapa: "deducciones-estatales",
        motivo: "DeduccionesEstatalesIncompletas",
        detalle: causas.map((c) => `${c.clave}: ${c.causa}`).join("; "),
      })
    const ajenasYPorHechosCentimos =
      (deduccionesEntrada?.ajenas?.autonomicasCentimos ?? 0) +
      deduccionesAutonomicas.derechoTotalCentimos
    // Lo que ya minora la cuota autonómica sin las solicitudes de 2025: alguna se calcula sobre el resto.
    const sinSolicitudes = conAutonomicas(ajenasYPorHechosCentimos)
    if (sinSolicitudes._tag === "Incompleta")
      return yield* incompletas(sinSolicitudes)
    // Solo vale una lista vacía si el campo falta: otra cosa que no sea una lista se rechaza al decodificar.
    const { deduccionesAutonomicas2025: solicitudes2025 = [] } = hechos
    const resAutonomicas2025 = evaluarDeduccionesAutonomicas2025({
      ejercicio,
      residencia,
      baseImponibleGeneralCentimos: BigInt(bases.baseImponibleGeneral),
      baseImponibleAhorroCentimos: BigInt(bases.baseImponibleAhorro),
      cuotaIntegraAutonomicaCentimos: BigInt(integra.autonomico.centimos),
      cuotaIntegraEstatalCentimos: BigInt(integra.estatal.centimos),
      cuotaGeneralEstatalCentimos: BigInt(cuotaGeneral.estatal.cuota.centimos),
      cuotaGeneralAutonomicaCentimos: BigInt(
        cuotaGeneral.autonomico.cuota.centimos
      ),
      baseLiquidableGeneralGravadaCentimos: BigInt(
        bases.baseLiquidableGeneralSometidaAGravamen
      ),
      edadContribuyente: hechos.contribuyente.edad,
      discapacidadContribuyente: hechos.contribuyente.discapacidad,
      minimoPersonalFamiliarAutonomicoCentimos: BigInt(
        minimos.minimoPersonalYFamiliarCentimos.autonomico
      ),
      minimoPersonalFamiliarEstatalCentimos: BigInt(
        minimos.minimoPersonalYFamiliarCentimos.estatal
      ),
      minimoContribuyenteEstatalCentimos: BigInt(
        minimoPorConceptoCentimos(minimos.estatal, "contribuyente")
      ),
      minimoDescendientesAutonomicoCentimos: BigInt(
        minimoPorConceptoCentimos(minimos.autonomico, "descendiente")
      ),
      minimoDescendientesEstatalCentimos: BigInt(
        minimoPorConceptoCentimos(minimos.estatal, "descendiente")
      ),
      // Casillas 0500 y 0510: la base general antes de compensar las negativas de otros años.
      baseLiquidableGeneralYAhorroCentimos: BigInt(
        bases.baseLiquidableGeneral + bases.baseLiquidableAhorro
      ),
      baseLiquidableAhorroCentimos: BigInt(bases.baseLiquidableAhorro),
      rendimientoIntegroTrabajoCentimos: BigInt(
        hechos.trabajo?.rendimientoIntegroCentimos ?? 0
      ),
      restoRentasCentimos: rentas.reduce(
        (suma, r) => suma + BigInt(r.centimos),
        0n
      ),
      rendimientoNetoReducidoTrabajoCentimos: BigInt(
        trabajo?.rendimientoNetoReducido.centimos ?? 0
      ),
      soloTrabajoYActividades: rentas.every(
        (r) => r.concepto === "actividadEconomica"
      ),
      deduccionesPreviasCuotaAutonomicaCentimos: BigInt(
        sinSolicitudes.autonomica.tramos[0].deducibleCentimos
      ),
      deduccionesEstatales: sinSolicitudes.deducciones.flatMap((d) =>
        d._tag === "Calculada" && d.estatal.centimos + d.autonomica.centimos > 0
          ? [d.clave]
          : []
      ),
      fechaDevengo: fechaCivilDevengo(ejercicio, hechos.devengo),
      solicitudes: solicitudes2025,
    })
    if (resAutonomicas2025._tag === "Rechazadas") {
      // Una ficha sin fórmula en el motor no es un hecho que la ley deje abierto.
      if (resAutonomicas2025.motivo === "RequiereAcreditacionManual2025")
        return yield* new ReglaPendienteCorte1({
          etapa: "deducciones-estatales",
          regla: "DeduccionAutonomicaSinFormula2025",
          detalle: resAutonomicas2025.detalle,
        })
      return yield* new LiquidacionCorte1NoDeterminada({
        etapa: "deducciones-estatales",
        motivo: "HechosContradictorios",
        detalle: resAutonomicas2025.detalle,
      })
    }
    const maxSafeBig = BigInt(Number.MAX_SAFE_INTEGER)
    if (resAutonomicas2025.derechoTotalCentimos > maxSafeBig) {
      return yield* new LiquidacionCorte1NoDeterminada({
        etapa: "deducciones-estatales",
        motivo: "HechosContradictorios",
        detalle:
          "El importe total de deducciones autonómicas 2025 excede el rango entero seguro de liquidación en Corte 1.",
      })
    }
    const derechoAutonomicas2025Centimos = Number(
      resAutonomicas2025.derechoTotalCentimos
    )
    if (
      resAutonomicas2025.derechoTotalCentimos > 0n &&
      (deduccionesEntrada?.ajenas?.autonomicasCentimos ?? 0) > 0
    ) {
      return yield* new LiquidacionCorte1NoDeterminada({
        etapa: "deducciones-estatales",
        motivo: "HechosContradictorios",
        detalle:
          "No pueden combinarse `deduccionesAutonomicas2025` con `deduccionesEstatales.ajenas.autonomicasCentimos`: evita duplicar deducciones autonómicas.",
      })
    }
    const calculada = (id: string) =>
      deduccionesAutonomicas.deducciones.some((d) => d.id === id)
    // Las fichas de 2025 que el motor también liquida desde otros hechos de la declaración.
    const yaLiquidadas = {
      madrid_cuidado_ascendientes: calculada("madrid-cuidado-ascendientes"),
      cyl_familia_numerosa: calculada("cyl-familia-numerosa-2025"),
      extremadura_enfermos_ela_familiares: calculada("extremadura-ela-2025"),
      cataluna_tramo_autonomico_inversion_vivienda_habitual:
        (deduccionesEntrada?.viviendaHabitual ?? null) !== null,
    }
    const duplicada = Object.entries(yaLiquidadas).find(
      ([codigo, liquidada]) =>
        liquidada && solicitudes2025.some((s) => s.codigo === codigo)
    )
    if (duplicada !== undefined) {
      return yield* new LiquidacionCorte1NoDeterminada({
        etapa: "deducciones-estatales",
        motivo: "HechosContradictorios",
        detalle: `La deducción '${duplicada[0]}' ya se liquidó desde otros hechos de la declaración y no puede duplicarse en \`deduccionesAutonomicas2025\`.`,
      })
    }
    const deduccionesEstatales = conAutonomicas(
      ajenasYPorHechosCentimos + derechoAutonomicas2025Centimos
    )
    if (deduccionesEstatales._tag === "Incompleta")
      return yield* incompletas(deduccionesEstatales)
    const suelo = cuotaLiquidaNoNegativa(ejercicio)
    const liquida: PorGravamen<ImporteCasilla> = {
      estatal: {
        casilla: null,
        centimos: deduccionesEstatales.estatal.cuotaResultanteCentimos,
      },
      autonomico: {
        casilla: null,
        centimos: deduccionesEstatales.autonomica.cuotaResultanteCentimos,
      },
    }
    const deduciblePorGravamen: PorGravamen<number> = {
      estatal: deduccionesEstatales.estatal.tramos.reduce(
        (acc, t) => acc + t.deducibleCentimos,
        0
      ),
      autonomico: deduccionesEstatales.autonomica.tramos.reduce(
        (acc, t) => acc + t.deducibleCentimos,
        0
      ),
    }

    const pasos: ReadonlyArray<PasoCorte1> = [
      ...(trabajo === null ? [] : pasosTrabajo(trabajo)),
      ...pasosIntegracion(bases),
      ...pasosMinimos(minimos),
      ...pasosAnualidades(anualidades),
      ...pasosCuotaGeneral(cuotaGeneral),
      ...pasosCuotasAhorro(cuotasAhorro),
      ...GRAVAMENES.map(
        (gravamen): PasoCorte1 => ({
          etapa: "cuota-integra",
          id: "cuota-integra",
          gravamen,
          casilla: integra[gravamen].casilla,
          centimos: integra[gravamen].centimos,
          exacto: null,
          empateMedioCentimo: false,
          operacion: `${euros(cuotaGeneral[gravamen].cuota.centimos)} (base general) + ${euros(cuotasAhorro[gravamen].cuota.centimos)} (base del ahorro)`,
          fuentes: [],
        })
      ),
      ...(deduccion === null ? [] : pasosCeutaMelilla(deduccion)),
      ...pasosDeduccionesEstatales(
        deduccionesEstatales.deducciones.flatMap((d) => d.pasos)
      ),
      ...pasosDeduccionesAutonomicas(deduccionesAutonomicas),
      ...resAutonomicas2025.deducciones.map(
        (d): PasoCorte1 => ({
          etapa: "deducciones-autonomicas",
          id: `autonomica-2025.${d.codigo}`,
          gravamen: "autonomico",
          casilla: null,
          centimos: Number(d.derechoCentimos),
          exacto: null,
          empateMedioCentimo: false,
          operacion: d.operacion,
          fuentes: [
            `${d.normativa} · Manual Renta 2025 Parte 2 (págs. ${d.paginasManual.join(", ")})`,
          ],
        })
      ),
      ...GRAVAMENES.map(
        (gravamen): PasoCorte1 => ({
          etapa: "cuota-liquida",
          id: "cuota-liquida",
          gravamen,
          casilla: null,
          centimos: liquida[gravamen].centimos,
          exacto: null,
          empateMedioCentimo: false,
          operacion: `máx(0, ${euros(integra[gravamen].centimos)} − ${euros(deduciblePorGravamen[gravamen])})`,
          fuentes: [
            `${suelo[gravamen].precepto} (${suelo[gravamen].redaccion})`,
          ],
        })
      ),
    ]

    const liquidacion: LiquidacionCorte1 = {
      hechos,
      catalogo: { identidad: catalogo.identidad, corte: catalogo.corte },
      trabajo,
      bases,
      minimos,
      anualidades,
      cuotaGeneral,
      cuotasAhorro,
      cuotaIntegra: integra,
      deduccionCeutaMelilla: deduccion,
      deduccionesEstatales,
      deduccionesAutonomicas,
      deduccionesAutonomicas2025: resAutonomicas2025.deducciones,
      cuotaLiquida: liquida,
      cuotaLiquidaTotalCentimos:
        liquida.estatal.centimos + liquida.autonomico.centimos,
      pasos,
      empates: pasos.filter((p) => p.empateMedioCentimo),
      alternativas: [],
    }
    return liquidacion
  }
)

const liquidar = Effect.fnUntraced(function* (
  hechos: HechosCorte1,
  rentasCalificadas: ReadonlyArray<ComponenteRenta>
) {
  yield* Effect.annotateCurrentSpan("corte1.ejercicio", hechos.ejercicio)
  yield* Effect.annotateCurrentSpan("corte1.residencia", hechos.residencia)
  yield* validarPeriodo(hechos)
  yield* validarAnualidades(hechos)
  const liquidacion = yield* liquidarConDesempate(
    hechos,
    REDONDEO_PRINCIPAL,
    rentasCalificadas
  )
  const otra = (redondeo: RedondeoCorte1) =>
    Effect.map(
      liquidarConDesempate(hechos, redondeo, rentasCalificadas),
      (otra): AlternativaCorte1 => ({ redondeo, liquidacion: otra })
    )
  const porCuantias =
    liquidacion.trabajo?.normativa.reduccion._tag === "Transitoria2018"
      ? yield* otra({
          desempate: "mitadArriba",
          transitoria2018: "porCuantias",
        })
      : null
  // Sin medios céntimos exactos, el otro desempate no cambia ningún paso.
  const candidatas = [
    liquidacion.empates.length > 0
      ? yield* otra({ desempate: "mitadAbajo", transitoria2018: "exacta" })
      : null,
    porCuantias,
    porCuantias !== null && porCuantias.liquidacion.empates.length > 0
      ? yield* otra({ desempate: "mitadAbajo", transitoria2018: "porCuantias" })
      : null,
  ]
  // Solo cuenta la alternativa que cambia algún céntimo de la traza.
  const alternativas = candidatas.filter(
    (a): a is AlternativaCorte1 =>
      a !== null &&
      (a.liquidacion.pasos.length !== liquidacion.pasos.length ||
        a.liquidacion.pasos.some(
          (p, i) => p.centimos !== liquidacion.pasos[i]?.centimos
        ))
  )
  const conAlternativas: LiquidacionCorte1 = { ...liquidacion, alternativas }
  return conAlternativas
})

/**
 * Liquidación pura del Corte 1 de una declaración individual, de los hechos
 * a la cuota líquida estatal y autonómica, con todas las escalas y cuantías
 * del catálogo normativo C1:
 *
 * 1. Rendimiento neto reducido del trabajo con la cotización real (arts. 19
 *    y 20).
 * 2. Bases imponibles y liquidables general y del ahorro (arts. 45 a 50).
 * 3. Mínimo personal y familiar estatal y autonómico y su reparto entre
 *    bases (arts. 56 a 61).
 * 4. Cuota íntegra general (arts. 63 y 74; DA 35.ª en 2012-2014), con la
 *    escala separada de las anualidades por alimentos a los hijos si
 *    procede (arts. 64 y 75).
 * 5. Cuotas íntegras del ahorro (arts. 66 y 76).
 * 6. Deducción del art. 68.4 si los hechos dan derecho, y cuota líquida de
 *    cada gravamen sin bajar de cero (arts. 67.2 y 77.2).
 *
 * Repite la liquidación con cada redondeo que la norma no fija resuelto de
 * otra forma (`alternativas`): los medios céntimos exactos hacia abajo y, en
 * 2018, la reducción de la DA 47.ª.1 con cada cuantía al céntimo. Así se ve
 * qué importes dependen de esos redondeos.
 *
 * Falla en cerrado y nunca devuelve un importe aproximado: `SinCobertura`
 * si el catálogo no cubre la residencia y el devengo; los fallos
 * `...NoDeterminada` de cada etapa si la norma o los hechos no fijan un
 * importe, también con hechos fuera del período impositivo;
 * `ReglaPendienteCorte1` si los hechos exigen una regla que el Corte 1 no
 * aplica (reducciones de la base, exenciones de la vivienda habitual o de
 * dividendos, rendimientos irregulares…).
 */
export const liquidarCorte1 = Effect.fn("LiquidacionCorte1.liquidar")(
  function* (hechos: HechosCorte1) {
    return yield* liquidar(hechos, [])
  }
)

/**
 * La misma liquidación con rentas que otro corte ya ha calificado, como el
 * rendimiento neto reducido de una actividad económica: cuentan como rentas
 * distintas del trabajo en el art. 20 y se integran en su base (arts. 45 a
 * 50) con el resto.
 */
export const liquidarCorte1ConRentas = Effect.fn(
  "LiquidacionCorte1.liquidarConRentas"
)(function* (
  hechos: HechosCorte1,
  rentasCalificadas: ReadonlyArray<ComponenteRenta>
) {
  return yield* liquidar(hechos, rentasCalificadas)
})
