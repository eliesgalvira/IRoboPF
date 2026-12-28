import { Effect } from "effect"

import type { Residencia } from "../../catalogo/esquema"
import type { AnioFiscal } from "../normativa/anio-fiscal"
import {
  cerrarCuotaDiferencial,
  entradaCierreDesdeCuotaLiquida,
  type CasillaCalculada,
  type CierreCuotaDiferencial,
  type OpcionesCierreCuotaDiferencial,
  type SentidoResultado,
} from "./cuota-diferencial/cierre-cuota-diferencial"
import type { PagoACuentaDeclarado } from "./cuota-diferencial/pagos-a-cuenta"
import {
  simularRetencionTrabajo,
  type EntradaRetencionTrabajo,
  type SimulacionRetencionTrabajo,
} from "./cuota-diferencial/retencion-trabajo/simulador-retencion-trabajo"
import {
  proyectarModelo100Unificado,
  type EstadoModelo100,
  type ProyeccionModelo100,
} from "./cuotas/casilla-modelo-100"
import { LiquidacionCorte1NoDeterminada } from "./errores-corte1"
import {
  liquidarCorte1,
  type HechosCorte1,
  type LiquidacionCorte1,
} from "./liquidar-corte1"
import {
  liquidarCorte2Autonomo,
  type HechosCorte2,
  type LiquidacionCorte2,
} from "./liquidar-corte2"

/**
 * Entrada anual compartida de la liquidación unificada: una sola secuencia de
 * hechos → trabajo / actividad → bases (F8) → mínimos y gravámenes →
 * deducciones estatales y art. 68.4 (F11) → cierre de cuota diferencial y
 * resultado a ingresar o devolver por casilla del Modelo 100 (F9).
 *
 * La simulación del tipo de retención (`simulacionRetencionTrabajo`) se
 * mantiene separada de los pagos a cuenta efectivos (`pagosACuenta` / modelo
 * 130): nunca sustituye ni añade importes certificados a la cuota diferencial.
 */
export type DeclaracionAnualUnificada =
  | {
      readonly _tag: "General"
      readonly hechos: HechosCorte1
      /** Retenciones e ingresos a cuenta efectivamente soportados y certificados. */
      readonly pagosACuenta?: ReadonlyArray<PagoACuentaDeclarado>
    }
  | {
      readonly _tag: "ConActividad"
      readonly hechos: HechosCorte2
    }

export interface EntradaLiquidacionAnualUnificada {
  readonly declaracion: DeclaracionAnualUnificada
  /** Deducciones posteriores a la cuota líquida (doble imposición, arts. 80 bis, 81, 81 bis). */
  readonly cierre?: OpcionesCierreCuotaDiferencial
  /**
   * Simulación informativa del procedimiento general de retención del trabajo
   * (arts. 82 a 86 RIRPF). Nunca se suma a los pagos a cuenta efectivos.
   */
  readonly simulacionRetencionTrabajo?: EntradaRetencionTrabajo
}

export interface LiquidacionAnualUnificada {
  readonly ejercicio: AnioFiscal
  readonly residencia: Residencia
  readonly corte1: LiquidacionCorte1
  readonly corte2: LiquidacionCorte2 | null
  readonly cierre: CierreCuotaDiferencial
  /** Resultado informativo de la simulación de retención del trabajo; null si no se solicita. */
  readonly simulacionRetencion: SimulacionRetencionTrabajo | null
  readonly casillas: ReadonlyArray<CasillaCalculada>
  /** Proyección completa y conciliada del Modelo 100 (2012–2025 definitivo, 2026 provisional). */
  readonly modelo100: ProyeccionModelo100
  readonly estadoModelo100: EstadoModelo100
  readonly cuotaLiquidaTotalCentimos: number
  readonly totalPagosACuentaCentimos: number
  readonly cuotaDiferencialCentimos: number
  readonly resultadoDeclaracionCentimos: number
  readonly sentido: SentidoResultado
  readonly limiteDevolucionArt103Centimos: number
}

const aCentimos = (euros: { readonly mul: (n: number) => { readonly toNumber: () => number } }) =>
  euros.mul(100).toNumber()

export const liquidarAnualUnificada = Effect.fn(
  "LiquidacionAnualUnificada.liquidar"
)(function* (entrada: EntradaLiquidacionAnualUnificada) {
  const simulacionRetencion =
    entrada.simulacionRetencionTrabajo === undefined
      ? null
      : yield* simularRetencionTrabajo(entrada.simulacionRetencionTrabajo)

  if (entrada.declaracion._tag === "ConActividad") {
    const { hechos } = entrada.declaracion
    if (
      hechos.cierreDiferencial !== undefined &&
      entrada.cierre !== undefined
    ) {
      return yield* new LiquidacionCorte1NoDeterminada({
        etapa: "hechos",
        motivo: "HechosContradictorios",
        detalle:
          "Las opciones de cierre diferencial llegan a la vez en `hechos.cierreDiferencial` y en `cierre`.",
      })
    }
    const corte2 = yield* liquidarCorte2Autonomo(
      entrada.cierre === undefined
        ? hechos
        : { ...hechos, cierreDiferencial: entrada.cierre }
    )
    const { cierre } = corte2
    const modelo100 = proyectarModelo100Unificado({
      ejercicio: hechos.ejercicio,
      corte1: corte2.corte1,
      cierre,
    })
    return {
      ejercicio: hechos.ejercicio,
      residencia: hechos.residencia,
      corte1: corte2.corte1,
      corte2,
      cierre,
      simulacionRetencion,
      casillas: cierre.casillas,
      modelo100,
      estadoModelo100: modelo100.estado,
      cuotaLiquidaTotalCentimos: corte2.cuotaLiquidaTotalCentimos,
      totalPagosACuentaCentimos: aCentimos(cierre.totalPagosACuenta),
      cuotaDiferencialCentimos: corte2.cuotaDiferencialCentimos,
      resultadoDeclaracionCentimos: corte2.resultadoDeclaracionCentimos,
      sentido: cierre.sentido,
      limiteDevolucionArt103Centimos: aCentimos(cierre.limiteDevolucionArt103),
    } satisfies LiquidacionAnualUnificada
  }

  const { hechos, pagosACuenta = [] } = entrada.declaracion
  const corte1 = yield* liquidarCorte1(hechos)
  const cierre = yield* cerrarCuotaDiferencial(
    entradaCierreDesdeCuotaLiquida({
      anio: hechos.ejercicio,
      cuotaLiquidaEstatalCentimos: corte1.cuotaLiquida.estatal.centimos,
      cuotaLiquidaAutonomicaCentimos: corte1.cuotaLiquida.autonomico.centimos,
      pagosACuenta,
      ...(entrada.cierre === undefined ? {} : { opciones: entrada.cierre }),
    })
  )

  const modelo100 = proyectarModelo100Unificado({
    ejercicio: hechos.ejercicio,
    corte1,
    cierre,
  })

  return {
    ejercicio: hechos.ejercicio,
    residencia: hechos.residencia,
    corte1,
    corte2: null,
    cierre,
    simulacionRetencion,
    casillas: cierre.casillas,
    modelo100,
    estadoModelo100: modelo100.estado,
    cuotaLiquidaTotalCentimos: corte1.cuotaLiquidaTotalCentimos,
    totalPagosACuentaCentimos: aCentimos(cierre.totalPagosACuenta),
    cuotaDiferencialCentimos: aCentimos(cierre.cuotaDiferencial),
    resultadoDeclaracionCentimos: aCentimos(cierre.resultadoDeclaracion),
    sentido: cierre.sentido,
    limiteDevolucionArt103Centimos: aCentimos(cierre.limiteDevolucionArt103),
  } satisfies LiquidacionAnualUnificada
})
