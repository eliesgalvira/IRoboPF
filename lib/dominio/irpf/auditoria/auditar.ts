/**
 * Operación inversa pura y browser-safe: `auditar`.
 *
 * Contrasta una declaración externa (gestoría o Renta WEB) frente a la
 * liquidación del motor mediante diff topológico del DAG de procedencia:
 * - Separa estrictamente divergencias raíz (`divergenciasRaiz`) de divergencias
 *   derivadas en cascada (`divergenciasDerivadas` con `causadaPor`).
 * - Evalúa propagación lineal exacta en `BigInt` y re-evaluación de escalas
 *   progresivas para no confundir un salto de base con múltiples errores de
 *   cuota.
 * - Adjunta a cada divergencia su procedencia legal BOE completa e hipótesis
 *   ordenadas de hechos faltantes o criterio discrepante.
 */
import Decimal from "decimal.js"
import { Effect, Exit } from "effect"

import { cuotaEscala } from "../../../catalogo/escala"
import type { Residencia } from "../../../catalogo/esquema"
import {
  referenciaBoeConsolidada,
  type ReferenciaLegalBoe,
} from "../../../procedencia/consulta-pura"
import type { AnioFiscal } from "../../normativa/anio-fiscal"
import {
  regimenAnualidades,
  type AtribucionAnualidadHijo,
  type EscalaSeparadaAnualidades,
} from "../cuota-general/anualidades-alimentos"
import {
  calcularCuotaGeneral,
  type CuotaGeneral,
} from "../cuota-general/cuota-general"
import { POLITICA_CUANTIZACION_CASILLA } from "../cuotas/casilla-modelo-100"
import { rentasDistintasDelTrabajo } from "../integracion/bases-corte1"
import {
  liquidarAnualUnificada,
  type EntradaLiquidacionAnualUnificada,
  type LiquidacionAnualUnificada,
} from "../liquidar-anual-unificada"
import { fechaCivilDevengo } from "../minimos/normativa-minimos"
import { calcularRendimientoTrabajo } from "../trabajo/rendimiento-trabajo"
import {
  parsearDeclaracionExterna,
  type DeclaracionExterna,
  type DeclaracionExternaParseada,
  type ErrorParseoDeclaracionExterna,
} from "./declaracion-externa"
import {
  construirGrafoProcedencia,
  decimalEurosACentimosBigInt,
  formatearCentimosBigInt,
  pasajeSelladoO,
  type CifraFiscalConProcedencia,
  type GrafoProcedencia,
  type IdNodoProcedencia,
  type NodoProcedencia,
} from "./grafo-procedencia"

export type CodigoHipotesisDivergencia =
  | "empate_medio_centimo"
  | "deduccion_autonomica_omitida_o_discrepante"
  | "deduccion_estatal_o_ceuta_melilla"
  | "minimo_personal_familiar_o_discapacidad"
  | "anualidades_alimentos_o_convivencia"
  | "escala_o_tipo_gravamen_discrepante"
  | "gasto_deducible_o_reduccion_trabajo"
  | "gasto_o_reduccion_actividad_economica"
  | "reduccion_prevision_social"
  | "pagos_a_cuenta_o_retenciones"
  | "deducciones_art81_o_abono_anticipado"
  | "renta_ahorro_no_declarada"
  | "hecho_o_criterio_no_declarado"

export interface HipotesisDivergencia {
  readonly codigo: CodigoHipotesisDivergencia
  readonly prioridad: number
  readonly titulo: string
  readonly explicacion: string
  readonly hechosARevisar: ReadonlyArray<string>
  readonly impactoEstimadoCentimos: bigint | null
  readonly procedenciaLegal: readonly [
    ReferenciaLegalBoe,
    ...ReadonlyArray<ReferenciaLegalBoe>,
  ]
}

export interface DiferenciaMonetaria {
  readonly calculadoCentimos: bigint
  readonly calculadoEuros: string
  readonly externoCentimos: bigint
  readonly externoEuros: string
  readonly deltaCentimos: bigint
  readonly deltaEuros: string
  readonly sentidoDelta: "externo_mayor" | "externo_menor" | "exacto"
}

export interface CoincidenciaNodo {
  readonly nodo: NodoProcedencia
  readonly claveExterna: string
  readonly diferencia: DiferenciaMonetaria
}

export interface DivergenciaRaiz {
  readonly tipo: "raiz"
  readonly nodo: NodoProcedencia
  readonly claveExterna: string
  readonly diferencia: DiferenciaMonetaria
  /** Parte del delta no explicada por nodos upstream ya divergentes. */
  readonly deltaResidualCentimos: bigint
  readonly deltaResidualEuros: string
  /** Parte del delta arrastrada desde divergencias raíz anteriores (0 si es origen puro). */
  readonly arrastrePrevioCentimos: bigint
  readonly arrastrePrevioEuros: string
  /** Nodos observados aguas abajo que arrastran en cascada esta causa raíz. */
  readonly afectaA: ReadonlyArray<IdNodoProcedencia>
  readonly hipotesis: readonly [
    HipotesisDivergencia,
    ...ReadonlyArray<HipotesisDivergencia>,
  ]
}

export interface DivergenciaDerivada {
  readonly tipo: "derivada"
  readonly nodo: NodoProcedencia
  readonly claveExterna: string
  readonly diferencia: DiferenciaMonetaria
  /** Nodos raíz del DAG que originan esta divergencia en cascada. */
  readonly causadaPor: readonly [
    IdNodoProcedencia,
    ...ReadonlyArray<IdNodoProcedencia>,
  ]
  readonly valorEsperadoPorArrastreCentimos: bigint | null
  readonly explicacionArrastre: string
}

export interface ResumenAuditoria {
  readonly ejercicio: AnioFiscal
  readonly residencia: Residencia
  readonly origenExterno: string
  readonly veredicto:
    | "coincide_exacto"
    | "divergencia_empate_medio_centimo"
    | "con_divergencias"
  readonly nodosContrastados: number
  readonly coincidencias: number
  readonly divergenciasRaiz: number
  readonly divergenciasDerivadas: number
  readonly resultadoMotor: CifraFiscalConProcedencia
}

export interface ResultadoAuditoria {
  readonly resumen: ResumenAuditoria
  readonly liquidacion: LiquidacionAnualUnificada
  readonly grafo: GrafoProcedencia
  readonly declaracionExterna: DeclaracionExternaParseada
  readonly coincidencias: ReadonlyArray<CoincidenciaNodo>
  readonly divergenciasRaiz: ReadonlyArray<DivergenciaRaiz>
  readonly divergenciasDerivadas: ReadonlyArray<DivergenciaDerivada>
}

export interface EntradaAuditoriaDeclaracion {
  readonly entrada: EntradaLiquidacionAnualUnificada
  readonly declaracionExterna: DeclaracionExterna | unknown
}

// ─── Helpers aritméticos exactos (BigInt + Decimal para escalas) ─────────────

const absBigInt = (n: bigint): bigint => (n < 0n ? -n : n)

const centimosBigIntAEurosDecimal = (centimos: bigint): Decimal =>
  new Decimal(formatearCentimosBigInt(centimos))

const cuantizarDecimalHalfUpBigInt = (
  exacto: Decimal
): { readonly centimos: bigint; readonly empateMedioCentimo: boolean } => {
  const redondeado = exacto.toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
  const empate = exacto.mul(200).isInteger() && !exacto.mul(100).isInteger()
  return {
    centimos: decimalEurosACentimosBigInt(redondeado),
    empateMedioCentimo: empate,
  }
}

const construirDiferencia = (
  calculadoCentimos: bigint,
  externoCentimos: bigint
): DiferenciaMonetaria => {
  const deltaCentimos = externoCentimos - calculadoCentimos
  return {
    calculadoCentimos,
    calculadoEuros: formatearCentimosBigInt(calculadoCentimos),
    externoCentimos,
    externoEuros: formatearCentimosBigInt(externoCentimos),
    deltaCentimos,
    deltaEuros: formatearCentimosBigInt(deltaCentimos),
    sentidoDelta:
      deltaCentimos === 0n
        ? "exacto"
        : deltaCentimos > 0n
          ? "externo_mayor"
          : "externo_menor",
  }
}

// ─── Propagación exacta sobre el DAG ─────────────────────────────────────────

interface PrediccionNodo {
  readonly centimos: bigint
  readonly exacta: boolean
  readonly empateMedioCentimo: boolean
}

const resolverAnualidadesParaBase = (
  liquidacion: LiquidacionAnualUnificada,
  blgCentimos: bigint
): EscalaSeparadaAnualidades | null => {
  const { anualidades, hechos, minimos } = liquidacion.corte1
  if (anualidades === null) return null
  if (anualidades._tag === "EscalaSeparada") {
    return blgCentimos > BigInt(anualidades.importeCentimos)
      ? anualidades
      : null
  }
  if (
    anualidades.motivo !== "ImporteNoInferiorABaseLiquidableGeneral" ||
    blgCentimos <= BigInt(anualidades.importeCentimos) ||
    hechos.anualidadesAlimentosHijos === null
  ) {
    return null
  }
  const blgNum = Number(blgCentimos)
  if (!Number.isSafeInteger(blgNum)) return null
  const declaradas = hechos.anualidadesAlimentosHijos
  const excluidos = new Set(
    minimos.exclusiones.flatMap((e) =>
      e.familiar === "descendiente" ? [e.indice] : []
    )
  )
  const tieneDetalle = declaradas.perceptores.some(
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
      ? declaradas.perceptores.map((p): AtribucionAnualidadHijo => {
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
  const nuevo = regimenAnualidades({
    devengo: fechaCivilDevengo(hechos.ejercicio, hechos.devengo),
    importeCentimos: declaradas.importeCentimos,
    baseLiquidableGeneralCentimos: blgNum,
    perceptoresConDerechoAlMinimo: declaradas.perceptores.map(
      (p) => p._tag === "Descendiente" && !excluidos.has(p.indice)
    ),
    ...(atribucionPorHijo === undefined ? {} : { atribucionPorHijo }),
  })
  return nuevo._tag === "EscalaSeparada" ? nuevo : null
}

const evaluarCuotaGeneralPropagada = (
  liquidacion: LiquidacionAnualUnificada,
  blgCentimos: bigint,
  minEstCentimos: bigint,
  minAutCentimos: bigint
): {
  readonly cuotaGeneral: CuotaGeneral
  readonly anualidades: EscalaSeparadaAnualidades | null
} | null => {
  const blgNum = Number(blgCentimos)
  const minEstNum = Number(minEstCentimos < 0n ? 0n : minEstCentimos)
  const minAutNum = Number(minAutCentimos < 0n ? 0n : minAutCentimos)
  if (
    !Number.isSafeInteger(blgNum) ||
    !Number.isSafeInteger(minEstNum) ||
    !Number.isSafeInteger(minAutNum)
  ) {
    return null
  }
  const anualidades = resolverAnualidadesParaBase(liquidacion, blgCentimos)
  const exit = Effect.runSyncExit(
    calcularCuotaGeneral(liquidacion.corte1.cuotaGeneral.normativa, {
      baseLiquidableGeneralCentimos: blgNum,
      minimoPersonalYFamiliarCentimos: {
        estatal: minEstNum,
        autonomico: minAutNum,
      },
      anualidades,
    })
  )
  return Exit.isSuccess(exit)
    ? { cuotaGeneral: exit.value, anualidades }
    : null
}

const predecirNodoConPropagacion = (
  nodo: NodoProcedencia,
  liquidacion: LiquidacionAnualUnificada,
  grafo: GrafoProcedencia,
  propagado: ReadonlyMap<IdNodoProcedencia, bigint>
): PrediccionNodo => {
  const valorDe = (id: IdNodoProcedencia): bigint =>
    propagado.get(id) ?? grafo.porId[id]?.cifra.centimos ?? 0n

  const { propagacion } = nodo

  switch (propagacion._tag) {
    case "Hoja":
      return {
        centimos: nodo.cifra.centimos,
        exacta: true,
        empateMedioCentimo: nodo.cifra.empateMedioCentimo,
      }

    case "Identidad":
      return {
        centimos: valorDe(propagacion.origen),
        exacta: true,
        empateMedioCentimo: nodo.cifra.empateMedioCentimo,
      }

    case "Lineal": {
      const sumaMotor = propagacion.terminos.reduce(
        (acc, t) =>
          acc + t.signo * (grafo.porId[t.nodo]?.cifra.centimos ?? 0n),
        0n
      )
      const sumaProp = propagacion.terminos.reduce(
        (acc, t) => acc + t.signo * valorDe(t.nodo),
        0n
      )
      if (propagacion.sueloCero) {
        const valor = sumaProp < 0n ? 0n : sumaProp
        return {
          centimos: valor,
          exacta: true,
          empateMedioCentimo: nodo.cifra.empateMedioCentimo,
        }
      }
      const offsetLocal = nodo.cifra.centimos - sumaMotor
      return {
        centimos: sumaProp + offsetLocal,
        exacta: true,
        empateMedioCentimo: nodo.cifra.empateMedioCentimo,
      }
    }

    case "MinimoEnBaseGeneral": {
      const base = valorDe(propagacion.base)
      const minimo = valorDe(propagacion.minimo)
      const basePos = base < 0n ? 0n : base
      const minPos = minimo < 0n ? 0n : minimo
      return {
        centimos: basePos < minPos ? basePos : minPos,
        exacta: true,
        empateMedioCentimo: false,
      }
    }

    case "MinimoEnBaseAhorro": {
      const ba = valorDe(propagacion.baseAhorro)
      const rem = valorDe(propagacion.minimoTotal) - valorDe(propagacion.minimoGeneral)
      const baPos = ba < 0n ? 0n : ba
      const remPos = rem < 0n ? 0n : rem
      return {
        centimos: baPos < remPos ? baPos : remPos,
        exacta: true,
        empateMedioCentimo: false,
      }
    }

    case "ReduccionTrabajoArt20": {
      const propNeto = valorDe(propagacion.rendimientoNeto)
      const motorNeto =
        grafo.porId[propagacion.rendimientoNeto]?.cifra.centimos ?? 0n
      if (propNeto === motorNeto) {
        return {
          centimos: nodo.cifra.centimos,
          exacta: true,
          empateMedioCentimo: nodo.cifra.empateMedioCentimo,
        }
      }
      const t = liquidacion.corte1.trabajo
      const ht = liquidacion.corte1.hechos.trabajo
      if (t === null || ht === null) {
        return {
          centimos: nodo.cifra.centimos,
          exacta: false,
          empateMedioCentimo: nodo.cifra.empateMedioCentimo,
        }
      }
      const deltaNeto = propNeto - BigInt(t.rendimientoNeto.centimos)
      const nuevoIntegroBig = BigInt(ht.rendimientoIntegroCentimos) + deltaNeto
      const nuevoIntegro = Number(nuevoIntegroBig)
      const propNetoNum = Number(propNeto)
      if (
        !Number.isSafeInteger(nuevoIntegro) ||
        !Number.isSafeInteger(propNetoNum)
      ) {
        return {
          centimos: nodo.cifra.centimos,
          exacta: false,
          empateMedioCentimo: nodo.cifra.empateMedioCentimo,
        }
      }
      const rentasNoTrabajo = liquidacion.corte1.bases.componentes.filter(
        (c) => c.concepto !== "trabajo"
      )
      const lecturas = rentasDistintasDelTrabajo(rentasNoTrabajo)
      try {
        const calculos = lecturas.map((otras) =>
          calcularRendimientoTrabajo(
            {
              rendimientoIntegroCentimos: nuevoIntegro,
              gastos: ht.gastos,
              movilidadGeografica: ht.movilidadGeografica,
              discapacidadTrabajadorActivo: ht.discapacidadTrabajadorActivo,
              atribucionIncrementos: ht.atribucionIncrementos,
              prolongacionActividadLaboral: ht.prolongacionActividadLaboral,
              ejercicio: liquidacion.corte1.hechos.ejercicio,
              devengo: liquidacion.corte1.hechos.devengo,
              rentasNoExentasDistintasDelTrabajoCentimos: otras,
            },
            "mitadArriba"
          )
        )
        const aplicadas = calculos.map((c) => {
          const totalReduccion =
            c.reduccion.cuantia.centimos +
            (c.reduccion.movilidadTransitoria2015?.centimos ?? 0)
          return Math.min(totalReduccion, Math.max(0, propNetoNum))
        })
        if (new Set(aplicadas).size !== 1) {
          return {
            centimos: nodo.cifra.centimos,
            exacta: false,
            empateMedioCentimo: nodo.cifra.empateMedioCentimo,
          }
        }
        const primero = calculos[0]!
        return {
          centimos: BigInt(aplicadas[0]!),
          exacta: true,
          empateMedioCentimo:
            primero.reduccion.cuantia.empateMedioCentimo ||
            (primero.reduccion.movilidadTransitoria2015?.empateMedioCentimo ??
              false),
        }
      } catch {
        return {
          centimos: nodo.cifra.centimos,
          exacta: false,
          empateMedioCentimo: nodo.cifra.empateMedioCentimo,
        }
      }
    }

    case "EscalaGeneral": {
      const blgId: IdNodoProcedencia =
        "bases.base_liquidable_general_sometida_gravamen"
      const minEstId: IdNodoProcedencia = "minimos.estatal"
      const minAutId: IdNodoProcedencia = "minimos.autonomico"
      const blg = valorDe(blgId)
      const motorBlg = grafo.porId[blgId]?.cifra.centimos ?? 0n
      const minEst = valorDe(minEstId)
      const motorMinEst = grafo.porId[minEstId]?.cifra.centimos ?? 0n
      const minAut = valorDe(minAutId)
      const motorMinAut = grafo.porId[minAutId]?.cifra.centimos ?? 0n
      const valorOrigen = valorDe(propagacion.origen)
      const motorOrigen = grafo.porId[propagacion.origen]?.cifra.centimos ?? 0n

      if (
        valorOrigen === motorOrigen &&
        blg === motorBlg &&
        minEst === motorMinEst &&
        minAut === motorMinAut
      ) {
        return {
          centimos: nodo.cifra.centimos,
          exacta: true,
          empateMedioCentimo: nodo.cifra.empateMedioCentimo,
        }
      }

      const evaluada = evaluarCuotaGeneralPropagada(
        liquidacion,
        blg,
        minEst,
        minAut
      )
      if (evaluada === null) {
        return {
          centimos: nodo.cifra.centimos,
          exacta: false,
          empateMedioCentimo: nodo.cifra.empateMedioCentimo,
        }
      }

      const parte = evaluada.cuotaGeneral[propagacion.gravamen]
      if (propagacion.objetivo === "base") {
        return {
          centimos: BigInt(parte.escalaSobreBase.centimos),
          exacta: true,
          empateMedioCentimo: parte.escalaSobreBase.empateMedioCentimo,
        }
      }

      // Objetivo "minimo": si no hay anualidades y el mínimo en base general
      // se sobrescribió directamente en la declaración externa, evaluamos
      // la escala seleccionada sobre ese importe observado.
      const minTotal = propagacion.gravamen === "estatal" ? minEst : minAut
      const minEnBaseEsperado =
        blg > 0n
          ? blg < (minTotal < 0n ? 0n : minTotal)
            ? blg
            : minTotal < 0n
              ? 0n
              : minTotal
          : 0n
      if (evaluada.anualidades === null && valorOrigen !== minEnBaseEsperado) {
        const regla = parte.escalaSobreMinimo.escala.regla
        if (regla._tag !== "Escala") {
          return {
            centimos: nodo.cifra.centimos,
            exacta: false,
            empateMedioCentimo: nodo.cifra.empateMedioCentimo,
          }
        }
        const basePos = valorOrigen < 0n ? 0n : valorOrigen
        const resEscala = cuotaEscala(
          regla,
          centimosBigIntAEurosDecimal(basePos)
        )
        if (resEscala._tag !== "Exacta") {
          return {
            centimos: nodo.cifra.centimos,
            exacta: false,
            empateMedioCentimo: nodo.cifra.empateMedioCentimo,
          }
        }
        const q = cuantizarDecimalHalfUpBigInt(resEscala.valor)
        return {
          centimos: q.centimos,
          exacta: true,
          empateMedioCentimo: q.empateMedioCentimo,
        }
      }

      return {
        centimos: BigInt(parte.escalaSobreMinimo.centimos),
        exacta: true,
        empateMedioCentimo: parte.escalaSobreMinimo.empateMedioCentimo,
      }
    }

    case "CuotaGeneralComplemento": {
      const blgId: IdNodoProcedencia =
        "bases.base_liquidable_general_sometida_gravamen"
      const minEstId: IdNodoProcedencia = "minimos.estatal"
      const minAutId: IdNodoProcedencia = "minimos.autonomico"
      const blg = valorDe(blgId)
      const motorBlg = grafo.porId[blgId]?.cifra.centimos ?? 0n
      const minEst = valorDe(minEstId)
      const motorMinEst = grafo.porId[minEstId]?.cifra.centimos ?? 0n
      const minAut = valorDe(minAutId)
      const propBase = valorDe(propagacion.escalaSobreBase)
      const motorBase =
        grafo.porId[propagacion.escalaSobreBase]?.cifra.centimos ?? 0n
      const propMin = valorDe(propagacion.escalaSobreMinimo)
      const motorMin =
        grafo.porId[propagacion.escalaSobreMinimo]?.cifra.centimos ?? 0n

      if (
        blg === motorBlg &&
        minEst === motorMinEst &&
        propBase === motorBase &&
        propMin === motorMin
      ) {
        return {
          centimos: nodo.cifra.centimos,
          exacta: true,
          empateMedioCentimo: nodo.cifra.empateMedioCentimo,
        }
      }

      const evaluada = evaluarCuotaGeneralPropagada(
        liquidacion,
        blg,
        minEst,
        minAut
      )
      if (evaluada === null) {
        return {
          centimos: nodo.cifra.centimos,
          exacta: false,
          empateMedioCentimo: nodo.cifra.empateMedioCentimo,
        }
      }
      const cuotaEscalaEst = propBase > propMin ? propBase - propMin : 0n
      const comp = evaluada.cuotaGeneral.estatal.complemento
      const cuotaComp = BigInt(comp?.cuota.centimos ?? 0)
      const empateComp =
        (comp?.sobreBase.empateMedioCentimo ?? false) ||
        (comp?.sobreMinimo.empateMedioCentimo ?? false)
      return {
        centimos: cuotaEscalaEst + cuotaComp,
        exacta: true,
        empateMedioCentimo: nodo.cifra.empateMedioCentimo || empateComp,
      }
    }

    case "EscalaAhorro": {
      const ba = valorDe(propagacion.baseAhorro)
      const ma = valorDe(propagacion.minimoAhorro)
      const motorBa = grafo.porId[propagacion.baseAhorro]?.cifra.centimos ?? 0n
      const motorMa = grafo.porId[propagacion.minimoAhorro]?.cifra.centimos ?? 0n
      if (ba === motorBa && ma === motorMa) {
        return {
          centimos: nodo.cifra.centimos,
          exacta: true,
          empateMedioCentimo: nodo.cifra.empateMedioCentimo,
        }
      }
      const normativaAhorro = liquidacion.corte1.cuotasAhorro.normativa
      const parte = liquidacion.corte1.cuotasAhorro[propagacion.gravamen]
      const basePos = ba < 0n ? 0n : ba
      const minPos = ma < 0n ? 0n : ma
      let total = 0n
      let empate = false

      if (normativaAhorro._tag === "GravarBaseNetaDeMinimo") {
        // Régimen anterior a 2015 (2012–2014): las escalas del ahorro (y el
        // complemento estatal DA 35.ª) gravan directamente la base neta del
        // remanente del mínimo (base − mínimo), sin minoración separada.
        const baseNeta = basePos > minPos ? basePos - minPos : 0n
        for (const sumando of parte.sumandos) {
          const evaluada = cuotaEscala(
            sumando.escala.regla,
            centimosBigIntAEurosDecimal(baseNeta)
          )
          if (evaluada._tag !== "Exacta") {
            return {
              centimos: nodo.cifra.centimos,
              exacta: false,
              empateMedioCentimo: nodo.cifra.empateMedioCentimo,
            }
          }
          const q = cuantizarDecimalHalfUpBigInt(evaluada.valor)
          total += q.centimos
          empate = empate || q.empateMedioCentimo
        }
        return {
          centimos: total < 0n ? 0n : total,
          exacta: true,
          empateMedioCentimo: empate,
        }
      }

      for (const sumando of parte.sumandos) {
        const evaluada = cuotaEscala(
          sumando.escala.regla,
          centimosBigIntAEurosDecimal(basePos)
        )
        if (evaluada._tag !== "Exacta") {
          return {
            centimos: nodo.cifra.centimos,
            exacta: false,
            empateMedioCentimo: nodo.cifra.empateMedioCentimo,
          }
        }
        const q = cuantizarDecimalHalfUpBigInt(evaluada.valor)
        total += q.centimos
        empate = empate || q.empateMedioCentimo
      }
      if (minPos > 0n && parte.sumandos.length > 0) {
        const reglaMin =
          parte.minoracion?.escala.regla ?? parte.sumandos[0]!.escala.regla
        const evaluada = cuotaEscala(
          reglaMin,
          centimosBigIntAEurosDecimal(minPos)
        )
        if (evaluada._tag !== "Exacta") {
          return {
            centimos: nodo.cifra.centimos,
            exacta: false,
            empateMedioCentimo: nodo.cifra.empateMedioCentimo,
          }
        }
        const q = cuantizarDecimalHalfUpBigInt(evaluada.valor)
        total -= q.centimos
        empate = empate || q.empateMedioCentimo
      }
      return {
        centimos: total < 0n ? 0n : total,
        exacta: true,
        empateMedioCentimo: empate,
      }
    }

    case "DerivadaNoLineal":
      return {
        centimos: nodo.cifra.centimos,
        exacta: false,
        empateMedioCentimo: nodo.cifra.empateMedioCentimo,
      }
  }
}

// ─── Generador de hipótesis fundamentadas en el dominio ──────────────────────

const refLey46Art11 = (): ReferenciaLegalBoe => ({
  idPasaje: null,
  idDocumentoBoe: "BOE-A-1998-29216",
  precepto: POLITICA_CUANTIZACION_CASILLA.titulo,
  tituloNorma: "Ley 46/1998, de 17 de diciembre, sobre introducción del euro",
  urlOficial: POLITICA_CUANTIZACION_CASILLA.referencia,
  vigencia: { desde: "1999-01-01", hasta: null, vigenteEn: null },
  sha256Documento: null,
  literal: POLITICA_CUANTIZACION_CASILLA.nota,
  facsimil: null,
  ficha: null,
})

const refLirpfFallback = (
  bloque: string,
  precepto: string,
  ejercicio: AnioFiscal
): ReferenciaLegalBoe =>
  referenciaBoeConsolidada({
    idDocumentoBoe: "BOE-A-2006-20764",
    bloque,
    precepto,
    tituloNorma:
      "Ley 35/2006, de 28 de noviembre, del Impuesto sobre la Renta de las Personas Físicas",
    vigenteEn: `${ejercicio}-12-31`,
  })

const generarHipotesis = (
  nodo: NodoProcedencia,
  diferencia: DiferenciaMonetaria,
  deltaResidualCentimos: bigint,
  liquidacion: LiquidacionAnualUnificada
): readonly [HipotesisDivergencia, ...ReadonlyArray<HipotesisDivergencia>] => {
  const { ejercicio, residencia, corte1, corte2, cierre } = liquidacion
  const devengo = fechaCivilDevengo(ejercicio, corte1.hechos.devengo)
  const hipotesis: Array<HipotesisDivergencia> = []
  const absDelta = absBigInt(deltaResidualCentimos)
  const hayEmpatesEnLiquidacion =
    nodo.cifra.empateMedioCentimo ||
    corte1.empates.length > 0 ||
    cierre.empatesMedioCentimo.length > 0

  // 1. Empate a medio céntimo (prioridad máxima si |delta| == 1 céntimo con empate presente)
  if (absDelta === 1n && hayEmpatesEnLiquidacion) {
    hipotesis.push({
      codigo: "empate_medio_centimo",
      prioridad: 1,
      titulo: "Diferencia de desempate a medio céntimo (0,005 €)",
      explicacion:
        "La diferencia es exactamente de 0,01 € y la liquidación contiene al menos un cálculo en empate exacto de medio céntimo. El motor aplica redondeo mitad al alza (Ley 46/1998 art. 11 / REDONDEAR1), mientras que el software externo puede haber aplicado redondeo al par o pérdida por punto flotante IEEE 754.",
      hechosARevisar: [
        "Verificar el importe exacto previo al redondeo en los pasos marcados con empateMedioCentimo.",
        ...(corte1.alternativas.length > 0
          ? [
              "Existen liquidaciones alternativas con los redondeos que la norma no fija resueltos de otra forma (`alternativas`).",
            ]
          : []),
      ],
      impactoEstimadoCentimos: deltaResidualCentimos,
      procedenciaLegal: [refLey46Art11(), ...nodo.cifra.procedenciaLegal],
    })
  }

  // 2. Reglas específicas por etapa y nodo
  if (
    nodo.id === "cuota_liquida.autonomica" ||
    nodo.id === "deducciones.autonomica_total" ||
    nodo.id === "cierre.cuota_liquida_autonomica_incrementada"
  ) {
    const omitidaEnExterna = deltaResidualCentimos > 0n
    hipotesis.push({
      codigo: "deduccion_autonomica_omitida_o_discrepante",
      prioridad: 2,
      titulo: omitidaEnExterna
        ? `Deducción autonómica de ${residencia} no aplicada en la declaración externa`
        : `Deducción autonómica de ${residencia} aplicada externamente por más de lo que dan los hechos`,
      explicacion: omitidaEnExterna
        ? `La cuota líquida autonómica externa supera a la calculada en ${formatearCentimosBigInt(deltaResidualCentimos)} €. Es compatible con una deducción autonómica de ${residencia} no consignada o minorada por la gestoría/borrador.`
        : `La cuota líquida autonómica externa es inferior en ${formatearCentimosBigInt(-deltaResidualCentimos)} €. Es compatible con una deducción autonómica de ${residencia} aplicada en la declaración externa por más de lo que justifican los hechos de la entrada.`,
      hechosARevisar: [
        `Revisar el anexo de deducciones autonómicas de ${residencia} para el ejercicio ${ejercicio} (familia numerosa, alquiler, guardería, nacimiento, donativos, discapacidad, etc.).`,
        "Comprobar el reparto autonómico de deducciones estatales (inversión en vivienda habitual transitoria o art. 68.4 Ceuta y Melilla).",
      ],
      impactoEstimadoCentimos: deltaResidualCentimos,
      procedenciaLegal: [
        refLirpfFallback(
          "a77",
          `LIRPF, arts. 77 y 78 y deducciones autonómicas (${residencia})`,
          ejercicio
        ),
        ...nodo.cifra.procedenciaLegal,
      ],
    })
  }

  if (
    nodo.id === "cuota_liquida.estatal" ||
    nodo.id === "deducciones.estatal_total" ||
    nodo.id === "cierre.cuota_liquida_estatal_incrementada"
  ) {
    hipotesis.push({
      codigo: "deduccion_estatal_o_ceuta_melilla",
      prioridad: 2,
      titulo: "Deducción estatal o por Ceuta y Melilla (art. 68 LIRPF) omitida o distinta",
      explicacion: `Discrepancia de ${formatearCentimosBigInt(deltaResidualCentimos)} € en la minoración estatal entre cuota íntegra y cuota líquida. Suele deberse a donativos (Ley 49/2002), inversión en empresas de nueva creación (art. 68.1), vivienda habitual transitoria (DT 18.ª), eficiencia energética (DA 50.ª), vehículo eléctrico (DA 58.ª) o Ceuta y Melilla (art. 68.4).`,
      hechosARevisar: [
        "Revisar justificantes de donativos, eficiencia energética, vehículos eléctricos, vivienda habitual anterior a 2013 y residencia en Ceuta o Melilla.",
      ],
      impactoEstimadoCentimos: deltaResidualCentimos,
      procedenciaLegal: [
        pasajeSelladoO(
          devengo,
          "boe-a-2006-20764.a68.4a",
          refLirpfFallback("a68", "LIRPF, arts. 67 y 68", ejercicio)
        ),
      ],
    })
  }

  if (nodo.etapa === "minimos") {
    const pasosTipicos: ReadonlyArray<readonly [bigint, string]> = [
      [115_000n, "incremento por edad ≥ 65 años o ascendiente (1.150 €)"],
      [140_000n, "incremento adicional por edad ≥ 75 años (1.400 €)"],
      [240_000n, "mínimo por primer descendiente (2.400 €)"],
      [270_000n, "mínimo por segundo descendiente (2.700 €)"],
      [280_000n, "incremento por descendiente menor de 3 años (2.800 €)"],
      [300_000n, "mínimo por discapacidad 33 %–64 % (3.000 €)"],
      [900_000n, "mínimo por discapacidad ≥ 65 % (9.000 €)"],
    ]
    const coincidente = pasosTipicos.find(
      ([importe]) => importe === absDelta || importe / 2n === absDelta
    )
    hipotesis.push({
      codigo: "minimo_personal_familiar_o_discapacidad",
      prioridad: 2,
      titulo:
        coincidente !== undefined
          ? `Posible omisión o reparto distinto de ${coincidente[1]}`
          : "Mínimo personal, familiar o por discapacidad omitido o prorrateado de forma distinta",
      explicacion: `Diferencia de ${formatearCentimosBigInt(deltaResidualCentimos)} € en ${nodo.etiqueta}. Comprobar edad a fecha de devengo, grado de discapacidad acreditado, convivencia o prorrateo por mitades entre progenitores (art. 61.1.ª LIRPF) y cuantías propias de ${residencia}.`,
      hechosARevisar: [
        "Edad del contribuyente y de descendientes/ascendientes a 31 de diciembre.",
        "Certificado de grado de discapacidad y necesidad de ayuda de terceras personas / movilidad reducida.",
        "Número de titulares con igual derecho al mínimo (prorrateo por mitades) y rentas del familiar (> 8.000 € o declaración > 1.800 €).",
        ...(nodo.gravamen === "autonomico"
          ? [
              `Cuantías autonómicas aprobadas por ${residencia} frente a las estatales del art. 57–60 LIRPF.`,
            ]
          : []),
      ],
      impactoEstimadoCentimos: deltaResidualCentimos,
      procedenciaLegal: [
        pasajeSelladoO(
          devengo,
          "boe-a-2006-20764.a57.1",
          refLirpfFallback("a57", "LIRPF, arts. 56 a 61", ejercicio)
        ),
      ],
    })
  }

  if (nodo.etapa === "cuota_general" || nodo.etapa === "cuota_ahorro") {
    if (
      nodo.etapa === "cuota_general" &&
      (corte1.hechos.anualidadesAlimentosHijos !== null ||
        corte1.hechos.descendientes.length > 0)
    ) {
      hipotesis.push({
        codigo: "anualidades_alimentos_o_convivencia",
        prioridad: 2,
        titulo:
          "Aplicación de escala separada de anualidades por alimentos o solapamiento de convivencia (arts. 64 y 75 LIRPF)",
        explicacion:
          "La cuota general puede diferir por aplicar o excluir la escala separada de anualidades por alimentos a favor de los hijos, o por el criterio de compatibilidad con el mínimo por descendientes en períodos de convivencia compartida (arts. 64 y 75 LIRPF).",
        hechosARevisar: [
          "Sentencia o convenio regulador (art. 7.k LIRPF) y cuantía satisfecha de anualidades por alimentos.",
          "Períodos efectivos de convivencia frente a períodos de pago de anualidades.",
        ],
        impactoEstimadoCentimos: deltaResidualCentimos,
        procedenciaLegal: [
          refLirpfFallback("a64", "LIRPF, arts. 64 y 75", ejercicio),
          ...nodo.cifra.procedenciaLegal,
        ],
      })
    }

    hipotesis.push({
      codigo: "escala_o_tipo_gravamen_discrepante",
      prioridad: 3,
      titulo:
        nodo.gravamen === "autonomico"
          ? `Escala o deflactación autonómica de ${residencia} (${ejercicio}) discrepante`
          : `Escala o tarifa ${nodo.etapa === "cuota_ahorro" ? "del ahorro" : "general estatal"} (${ejercicio}) discrepante`,
      explicacion: `Con las mismas bases y mínimos upstream, la cuota diverge en ${formatearCentimosBigInt(deltaResidualCentimos)} €. Puede indicar aplicación de la escala de otra comunidad autónoma, de un ejercicio anterior sin deflactación o de una rama de tarifa distinta.`,
      hechosARevisar: [
        `Comunidad autónoma de residencia habitual declarada (${residencia}) y ejercicio fiscal (${ejercicio}).`,
        "Tramos y tipos marginales de la escala aplicada frente al catálogo normativo BOE.",
      ],
      impactoEstimadoCentimos: deltaResidualCentimos,
      procedenciaLegal: nodo.cifra.procedenciaLegal,
    })
  }

  if (
    nodo.etapa === "trabajo" ||
    (nodo.id === "bases.base_imponible_general" && corte1.trabajo !== null)
  ) {
    hipotesis.push({
      codigo: "gasto_deducible_o_reduccion_trabajo",
      prioridad: 2,
      titulo: "Gasto deducible (art. 19.2) o reducción del trabajo (art. 20) omitida o distinta",
      explicacion: `Divergencia de ${formatearCentimosBigInt(deltaResidualCentimos)} € en rendimientos del trabajo o su integración en base general. Revisar cotizaciones a la Seguridad Social, cuotas sindicales/colegio profesional, gastos de defensa jurídica, movilidad geográfica (+2.000 €), trabajador activo con discapacidad (+3.500 €/7.750 €) o reducción del art. 20.`,
      hechosARevisar: [
        "Certificado de retenciones e ingresos del pagador (íntegro y cotizaciones a la Seguridad Social).",
        "Otros gastos del art. 19.2.d–f) (2.000 € generales, movilidad geográfica, discapacidad activa).",
        "Rentas distintas del trabajo (> 6.500 €) que excluyen la reducción del art. 20 LIRPF.",
      ],
      impactoEstimadoCentimos: deltaResidualCentimos,
      procedenciaLegal: [
        pasajeSelladoO(
          devengo,
          "boe-a-2006-20764.a19.2f",
          refLirpfFallback("a19", "LIRPF, art. 19.2", ejercicio)
        ),
        pasajeSelladoO(
          devengo,
          "boe-a-2006-20764.a20.umbral",
          refLirpfFallback("a20", "LIRPF, art. 20", ejercicio)
        ),
      ],
    })
  }

  if (
    nodo.etapa === "actividad" ||
    (nodo.id === "bases.base_imponible_general" && corte2 !== null)
  ) {
    hipotesis.push({
      codigo: "gasto_o_reduccion_actividad_economica",
      prioridad: 2,
      titulo:
        "Gastos deducibles, difícil justificación (art. 30.2.ª RIRPF) o reducción de actividad económica discrepante",
      explicacion: `Divergencia de ${formatearCentimosBigInt(deltaResidualCentimos)} € en la actividad económica. Revisar la aplicación del 5 % de gastos de difícil justificación (tope 2.000 €), las cuotas RETA efectivamente pagadas, seguros de enfermedad, suministros o las reducciones del art. 32 LIRPF.`,
      hechosARevisar: [
        "Libros registro de ingresos y gastos deducibles, cuotas RETA y amortizaciones.",
        "Aplicación del 5 % de difícil justificación en estimación directa simplificada (art. 30.2.ª RIRPF).",
        "Reducciones por inicio de actividad (art. 32.3) o rendimientos irregulares (art. 32.1).",
      ],
      impactoEstimadoCentimos: deltaResidualCentimos,
      procedenciaLegal: [
        pasajeSelladoO(
          devengo,
          "boe-a-2007-6820.a30.2",
          refLirpfFallback("a28", "LIRPF, arts. 28 a 32", ejercicio)
        ),
      ],
    })
  }

  if (
    nodo.id === "bases.reduccion_prevision_social" ||
    nodo.id === "bases.base_liquidable_general" ||
    nodo.id === "bases.base_liquidable_general_sometida_gravamen"
  ) {
    hipotesis.push({
      codigo: "reduccion_prevision_social",
      prioridad: 2,
      titulo: "Reducción por aportaciones a previsión social (arts. 51 y 52) o compensación de bases",
      explicacion: `La base liquidable general difiere en ${formatearCentimosBigInt(deltaResidualCentimos)} €. Comprobar el límite de 1.500 € (o ampliaciones por planes de empleo/autónomos), el tope del 30 % de rendimientos netos del trabajo/actividades, excesos pendientes de ejercicios anteriores o pensiones compensatorias.`,
      hechosARevisar: [
        "Certificado de aportaciones a planes de pensiones individuales, de empleo o mutualidades.",
        "Excesos de aportaciones no reducidos en los 5 ejercicios anteriores y bases liquidables negativas pendientes.",
      ],
      impactoEstimadoCentimos: deltaResidualCentimos,
      procedenciaLegal: [
        pasajeSelladoO(
          devengo,
          "boe-a-2006-20764.a52.1b",
          refLirpfFallback("a52", "LIRPF, arts. 50 a 52", ejercicio)
        ),
      ],
    })
  }

  if (
    nodo.id === "bases.base_imponible_ahorro" ||
    nodo.id === "bases.base_liquidable_ahorro"
  ) {
    hipotesis.push({
      codigo: "renta_ahorro_no_declarada",
      prioridad: 2,
      titulo: "Rendimiento de capital mobiliario o ganancia/pérdida patrimonial discrepante en base del ahorro",
      explicacion: `La base del ahorro diverge en ${formatearCentimosBigInt(deltaResidualCentimos)} €. Revisar dividendos, intereses, transmisiones patrimoniales y compensación cruzada de saldos negativos (límite 25 % art. 49 LIRPF) o pérdidas pendientes de los 4 ejercicios anteriores.`,
      hechosARevisar: [
        "Información fiscal de entidades financieras (intereses, dividendos, fondos, acciones).",
        "Saldos negativos de ganancias/pérdidas pendientes de compensar de los 4 años previos.",
      ],
      impactoEstimadoCentimos: deltaResidualCentimos,
      procedenciaLegal: nodo.cifra.procedenciaLegal,
    })
  }

  if (
    nodo.id.startsWith("cierre.pagos_") ||
    nodo.id === "cierre.total_pagos_a_cuenta" ||
    nodo.id === "cierre.cuota_diferencial"
  ) {
    hipotesis.push({
      codigo: "pagos_a_cuenta_o_retenciones",
      prioridad: 2,
      titulo: "Retenciones, ingresos a cuenta o pagos fraccionados (Modelo 130/131) discrepantes",
      explicacion: `Diferencia de ${formatearCentimosBigInt(deltaResidualCentimos)} € en pagos a cuenta o cuota diferencial. Comprobar certificados de retenciones (trabajo, capital mobiliario, arrendamientos, actividades profesionales) y los importes efectivamente ingresados en los Modelos 130/131.`,
      hechosARevisar: [
        "Certificados de retenciones e ingresos a cuenta emitidos por pagadores.",
        "Justificantes de ingreso de pagos fraccionados trimestrales (Modelos 130/131).",
      ],
      impactoEstimadoCentimos: deltaResidualCentimos,
      procedenciaLegal: [
        pasajeSelladoO(
          devengo,
          "boe-a-2006-20764.a79.cuota",
          refLirpfFallback("a79", "LIRPF, art. 79", ejercicio)
        ),
        ...(corte2 !== null
          ? [
              pasajeSelladoO(
                devengo,
                "boe-a-2007-6820.a110.1a",
                refLirpfFallback("a101", "LIRPF, art. 101", ejercicio)
              ),
            ]
          : []),
      ],
    })
  }

  if (
    nodo.id === "cierre.resultado_declaracion" ||
    nodo.id.includes("maternidad") ||
    nodo.id.includes("familia_numerosa") ||
    nodo.id.includes("discapacidad") ||
    nodo.id.includes("discrepancia_criterio")
  ) {
    hipotesis.push({
      codigo: "deducciones_art81_o_abono_anticipado",
      prioridad: 2,
      titulo:
        "Deducción por maternidad (art. 81), familia numerosa/discapacidad (art. 81 bis) o abonos anticipados discrepantes",
      explicacion: `Diferencia de ${formatearCentimosBigInt(deltaResidualCentimos)} € en el cierre tras cuota diferencial. Revisar deducción por maternidad y gastos de guardería, deducciones del art. 81 bis y los abonos anticipados cobrados durante el ejercicio (que suman al resultado).`,
      hechosARevisar: [
        "Meses con derecho a deducción por maternidad / gastos de custodia y abonos anticipados percibidos.",
        "Deducciones del art. 81 bis (familia numerosa, descendiente/ascendiente/cónyuge con discapacidad) y regularizaciones.",
      ],
      impactoEstimadoCentimos: deltaResidualCentimos,
      procedenciaLegal: [
        pasajeSelladoO(
          devengo,
          "boe-a-2006-20764.a81.1",
          refLirpfFallback("a81", "LIRPF, arts. 81 y 81 bis", ejercicio)
        ),
      ],
    })
  }

  // Respaldo garantizado para que ninguna divergencia raíz quede sin hipótesis
  if (hipotesis.length === 0) {
    hipotesis.push({
      codigo: "hecho_o_criterio_no_declarado",
      prioridad: 5,
      titulo: `Hecho fiscal omitido o criterio distinto en ${nodo.etiqueta}`,
      explicacion: `El valor externo (${diferencia.externoEuros} €) difiere del calculado (${diferencia.calculadoEuros} €) en ${formatearCentimosBigInt(deltaResidualCentimos)} € sin que las casillas upstream proporcionadas expliquen el salto.`,
      hechosARevisar: [
        `Contrastar los hechos de entrada de «${nodo.etiqueta}» (${nodo.cifra.formula}).`,
        "Aportar casillas intermedias upstream para acotar el nodo exacto de divergencia.",
      ],
      impactoEstimadoCentimos: deltaResidualCentimos,
      procedenciaLegal: nodo.cifra.procedenciaLegal,
    })
  }

  hipotesis.sort((a, b) => a.prioridad - b.prioridad)
  return [hipotesis[0]!, ...hipotesis.slice(1)]
}

// ─── Diff topológico del DAG ─────────────────────────────────────────────────

/**
 * Ejecuta el diff topológico puro sobre una liquidación ya calculada y una
 * declaración externa ya parseada.
 */
export const contrastarGrafoConDeclaracionExterna = (
  liquidacion: LiquidacionAnualUnificada,
  grafo: GrafoProcedencia,
  declaracionExterna: DeclaracionExternaParseada
): ResultadoAuditoria => {
  const propagado = new Map<IdNodoProcedencia, bigint>()
  const raicesQueAfectan = new Map<IdNodoProcedencia, Set<IdNodoProcedencia>>()

  const coincidencias: Array<CoincidenciaNodo> = []
  const raicesMutables = new Map<
    IdNodoProcedencia,
    {
      readonly nodo: NodoProcedencia
      readonly claveExterna: string
      readonly diferencia: DiferenciaMonetaria
      readonly deltaResidualCentimos: bigint
      readonly arrastrePrevioCentimos: bigint
      readonly afectaA: Array<IdNodoProcedencia>
      readonly hipotesis: readonly [
        HipotesisDivergencia,
        ...ReadonlyArray<HipotesisDivergencia>,
      ]
    }
  >()
  const ordenRaices: Array<IdNodoProcedencia> = []
  const divergenciasDerivadas: Array<DivergenciaDerivada> = []

  for (const nodo of grafo.nodos) {
    const prediccion = predecirNodoConPropagacion(
      nodo,
      liquidacion,
      grafo,
      propagado
    )

    // Recopila causas raíz upstream que realmente alteraron alguna dependencia directa
    const causasUpstream = new Set<IdNodoProcedencia>()
    for (const depId of nodo.dependencias) {
      const depMotor = grafo.porId[depId]?.cifra.centimos ?? 0n
      const depProp = propagado.get(depId) ?? depMotor
      const depRaices = raicesQueAfectan.get(depId)
      if (
        depRaices !== undefined &&
        depRaices.size > 0 &&
        (depProp !== depMotor || raicesMutables.has(depId))
      ) {
        for (const r of depRaices) {
          causasUpstream.add(r)
        }
      }
    }

    const entradaExt = declaracionExterna.porNodo[nodo.id]

    if (entradaExt === undefined) {
      // Nodo no observado en la declaración externa: propagamos el valor predicho
      propagado.set(nodo.id, prediccion.centimos)
      if (
        causasUpstream.size > 0 &&
        (prediccion.centimos !== nodo.cifra.centimos || !prediccion.exacta)
      ) {
        raicesQueAfectan.set(nodo.id, causasUpstream)
      }
      continue
    }

    const externo = entradaExt.centimos
    const diferencia = construirDiferencia(nodo.cifra.centimos, externo)

    if (diferencia.deltaCentimos === 0n) {
      coincidencias.push({
        nodo,
        claveExterna: entradaExt.fuenteClave,
        diferencia,
      })
      propagado.set(nodo.id, externo)
      // Si el nodo coincide exactamente con el motor, corta el arrastre hacia abajo
      continue
    }

    // Nodo observado y divergente: decidir si es divergencia raíz o derivada en cascada
    const residuo = externo - prediccion.centimos
    const toleradoPorEmpate =
      absBigInt(residuo) === 1n && prediccion.empateMedioCentimo

    const explicadaPorArrastre =
      causasUpstream.size > 0 &&
      prediccion.exacta &&
      (residuo === 0n || toleradoPorEmpate)

    if (explicadaPorArrastre) {
      const listaCausas = [...causasUpstream]
      const causadaPor: readonly [
        IdNodoProcedencia,
        ...ReadonlyArray<IdNodoProcedencia>,
      ] = [listaCausas[0]!, ...listaCausas.slice(1)]

      for (const causaId of listaCausas) {
        raicesMutables.get(causaId)?.afectaA.push(nodo.id)
      }

      const explicacionArrastre = prediccion.exacta
        ? `Divergencia de ${diferencia.deltaEuros} € explicada íntegramente por propagación de ${listaCausas.join(", ")} (valor esperado por arrastre: ${formatearCentimosBigInt(prediccion.centimos)} €).`
        : `Divergencia de ${diferencia.deltaEuros} € en nodo derivado no lineal aguas abajo de ${listaCausas.join(", ")}.`

      divergenciasDerivadas.push({
        tipo: "derivada",
        nodo,
        claveExterna: entradaExt.fuenteClave,
        diferencia,
        causadaPor,
        valorEsperadoPorArrastreCentimos: prediccion.exacta
          ? prediccion.centimos
          : null,
        explicacionArrastre,
      })

      propagado.set(nodo.id, externo)
      raicesQueAfectan.set(nodo.id, causasUpstream)
    } else {
      const arrastrePrevio =
        causasUpstream.size > 0 && prediccion.exacta
          ? prediccion.centimos - nodo.cifra.centimos
          : 0n
      const deltaResidual =
        causasUpstream.size > 0 && prediccion.exacta
          ? residuo
          : diferencia.deltaCentimos

      const hipotesis = generarHipotesis(
        nodo,
        diferencia,
        deltaResidual,
        liquidacion
      )

      raicesMutables.set(nodo.id, {
        nodo,
        claveExterna: entradaExt.fuenteClave,
        diferencia,
        deltaResidualCentimos: deltaResidual,
        arrastrePrevioCentimos: arrastrePrevio,
        afectaA: [],
        hipotesis,
      })
      ordenRaices.push(nodo.id)

      propagado.set(nodo.id, externo)
      raicesQueAfectan.set(
        nodo.id,
        new Set<IdNodoProcedencia>([...causasUpstream, nodo.id])
      )
    }
  }

  const divergenciasRaiz: ReadonlyArray<DivergenciaRaiz> = ordenRaices.map(
    (id) => {
      const r = raicesMutables.get(id)!
      return {
        tipo: "raiz",
        nodo: r.nodo,
        claveExterna: r.claveExterna,
        diferencia: r.diferencia,
        deltaResidualCentimos: r.deltaResidualCentimos,
        deltaResidualEuros: formatearCentimosBigInt(r.deltaResidualCentimos),
        arrastrePrevioCentimos: r.arrastrePrevioCentimos,
        arrastrePrevioEuros: formatearCentimosBigInt(r.arrastrePrevioCentimos),
        afectaA: r.afectaA,
        hipotesis: r.hipotesis,
      }
    }
  )

  const soloEmpateMedioCentimo =
    divergenciasRaiz.length > 0 &&
    divergenciasRaiz.every(
      (d) =>
        d.hipotesis[0].codigo === "empate_medio_centimo" &&
        absBigInt(d.deltaResidualCentimos) === 1n
    )

  const veredicto: ResumenAuditoria["veredicto"] =
    divergenciasRaiz.length === 0 && divergenciasDerivadas.length === 0
      ? "coincide_exacto"
      : soloEmpateMedioCentimo
        ? "divergencia_empate_medio_centimo"
        : "con_divergencias"

  const nodoResultado = grafo.porId["cierre.resultado_declaracion"]
  if (nodoResultado === undefined) {
    throw new RangeError(
      "El grafo de procedencia no contiene el nodo cierre.resultado_declaracion."
    )
  }

  return {
    resumen: {
      ejercicio: liquidacion.ejercicio,
      residencia: liquidacion.residencia,
      origenExterno: declaracionExterna.origen,
      veredicto,
      nodosContrastados: declaracionExterna.entradas.length,
      coincidencias: coincidencias.length,
      divergenciasRaiz: divergenciasRaiz.length,
      divergenciasDerivadas: divergenciasDerivadas.length,
      resultadoMotor: nodoResultado.cifra,
    },
    liquidacion,
    grafo,
    declaracionExterna,
    coincidencias,
    divergenciasRaiz,
    divergenciasDerivadas,
  }
}

/**
 * Operación inversa principal: liquida los hechos con el motor oficial,
 * construye su DAG de procedencia, parsea la declaración externa en la
 * frontera y devuelve el diff topológico separando causas raíz y cascada.
 */
export const auditar = Effect.fn("AuditoriaDeclaracion.auditar")(function* (
  peticion: EntradaAuditoriaDeclaracion
) {
  const liquidacion = yield* liquidarAnualUnificada(peticion.entrada)
  const grafo = construirGrafoProcedencia(liquidacion)
  const declaracionExterna = yield* parsearDeclaracionExterna(
    peticion.declaracionExterna,
    grafo
  )
  return contrastarGrafoConDeclaracionExterna(
    liquidacion,
    grafo,
    declaracionExterna
  )
})

/** Alias explícito de dominio para auditoría de declaraciones externas. */
export const auditarDeclaracionExterna = auditar

export type ErrorAuditoriaDeclaracion =
  | Effect.Error<ReturnType<typeof liquidarAnualUnificada>>
  | ErrorParseoDeclaracionExterna
