/**
 * Serialización JSON segura con `BigInt` y proyección estructurada para la CLI
 * y el servidor MCP de IRoboPF.
 *
 * Respeta la invariante de procedencia: las cifras fiscales exportadas se
 * presentan vinculadas a sus nodos de procedencia (regla BOE + entradas).
 */
import Decimal from "decimal.js"
import { Option } from "effect"

import type { ResultadoAuditoria } from "../lib/dominio/irpf/auditoria/auditar"
import {
  construirGrafoProcedencia,
  type CifraFiscalConProcedencia,
  type GrafoProcedencia,
  type IdNodoProcedencia,
} from "../lib/dominio/irpf/auditoria/grafo-procedencia"
import type { LiquidacionAnualUnificada } from "../lib/dominio/irpf/liquidar-anual-unificada"

export const normalizarParaJson = (valor: unknown): unknown => {
  if (typeof valor === "bigint") {
    return valor.toString()
  }
  if (valor instanceof Decimal) {
    return valor.toFixed()
  }
  if (Option.isOption(valor)) {
    return Option.isSome(valor) ? normalizarParaJson(valor.value) : null
  }
  if (Array.isArray(valor)) {
    return valor.map(normalizarParaJson)
  }
  if (valor !== null && typeof valor === "object") {
    const salida: Record<string, unknown> = {}
    for (const [clave, v] of Object.entries(valor)) {
      if (v !== undefined) {
        salida[clave] = normalizarParaJson(v)
      }
    }
    return salida
  }
  return valor
}

export const serializarJsonSeguro = (valor: unknown, sangria = 2): string =>
  JSON.stringify(normalizarParaJson(valor), null, sangria)

const cifraDeNodo = (
  grafo: GrafoProcedencia,
  id: IdNodoProcedencia
): CifraFiscalConProcedencia | null => grafo.porId[id]?.cifra ?? null

/**
 * Proyección JSON de `irobopf liquidar`: toda cifra fiscal aparece como
 * `CifraFiscalConProcedencia` (valor exacto en céntimos + fórmula + entradas +
 * referencia legal BOE), acompañada de la proyección del Modelo 100 y el DAG.
 */
export const proyectarLiquidacionJson = (
  liquidacion: LiquidacionAnualUnificada,
  grafoOpcional?: GrafoProcedencia
) => {
  const grafo = grafoOpcional ?? construirGrafoProcedencia(liquidacion)

  return normalizarParaJson({
    ejercicio: liquidacion.ejercicio,
    residencia: liquidacion.residencia,
    estadoModelo100: liquidacion.estadoModelo100,
    sentido: liquidacion.sentido,
    catalogo: {
      identidad: grafo.catalogoIdentidad,
      corte: grafo.catalogoCorte,
    },
    ordenModelo100: liquidacion.modelo100.orden,
    notaProvisional: liquidacion.modelo100.notaProvisional,
    resumenConProcedencia: {
      baseImponibleGeneral: cifraDeNodo(grafo, "bases.base_imponible_general"),
      baseImponibleAhorro: cifraDeNodo(grafo, "bases.base_imponible_ahorro"),
      baseLiquidableGeneral: cifraDeNodo(
        grafo,
        "bases.base_liquidable_general_sometida_gravamen"
      ),
      baseLiquidableAhorro: cifraDeNodo(grafo, "bases.base_liquidable_ahorro"),
      minimoEstatal: cifraDeNodo(grafo, "minimos.estatal"),
      minimoAutonomico: cifraDeNodo(grafo, "minimos.autonomico"),
      cuotaIntegraEstatal: cifraDeNodo(grafo, "cuota_integra.estatal"),
      cuotaIntegraAutonomica: cifraDeNodo(grafo, "cuota_integra.autonomica"),
      cuotaLiquidaEstatal: cifraDeNodo(grafo, "cuota_liquida.estatal"),
      cuotaLiquidaAutonomica: cifraDeNodo(grafo, "cuota_liquida.autonomica"),
      totalPagosACuenta: cifraDeNodo(grafo, "cierre.total_pagos_a_cuenta"),
      cuotaDiferencial: cifraDeNodo(grafo, "cierre.cuota_diferencial"),
      resultadoDeclaracion: cifraDeNodo(grafo, "cierre.resultado_declaracion"),
    },
    casillasModelo100: grafo.nodos
      .filter((n) => n.conceptoModelo100 !== null)
      .map((n) => ({
        nodoId: n.id,
        etapa: n.etapa,
        concepto: n.conceptoModelo100,
        casilla: n.casillaModelo100,
        etiqueta: n.etiqueta,
        cifra: n.cifra,
      })),
    grafoProcedencia: {
      nodos: grafo.nodos,
      porCasilla: grafo.porCasilla,
      porConcepto: grafo.porConcepto,
    },
  })
}

/** Proyección JSON autocontenida de `irobopf auditar`. */
export const proyectarAuditoriaJson = (resultado: ResultadoAuditoria) =>
  normalizarParaJson({
    resumen: resultado.resumen,
    declaracionExterna: {
      origen: resultado.declaracionExterna.origen,
      ejercicio: resultado.declaracionExterna.ejercicio,
      entradas: resultado.declaracionExterna.entradas,
    },
    divergenciasRaiz: resultado.divergenciasRaiz,
    divergenciasDerivadas: resultado.divergenciasDerivadas,
    coincidencias: resultado.coincidencias,
    grafoProcedencia: {
      ejercicio: resultado.grafo.ejercicio,
      residencia: resultado.grafo.residencia,
      estadoModelo100: resultado.grafo.estadoModelo100,
      catalogoIdentidad: resultado.grafo.catalogoIdentidad,
      catalogoCorte: resultado.grafo.catalogoCorte,
      nodos: resultado.grafo.nodos,
    },
  })
