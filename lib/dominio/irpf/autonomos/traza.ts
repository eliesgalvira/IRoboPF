// Traza de cálculo: cada importe es un `Paso` con su fórmula, sus operandos
// y los fundamentos que lo respaldan. El estado de procedencia del paso se
// deriva de sus fundamentos: basta uno pendiente para que el paso lo sea.
import type Decimal from "decimal.js"

import type { EstadoVerificacion, EvidenciaId } from "./evidencia"

export interface Paso {
  readonly id: string
  readonly concepto: string
  readonly formula: string
  readonly resultado: Decimal
  readonly fundamentos: ReadonlyArray<EvidenciaId>
  readonly estado: EstadoVerificacion
  // Usa un parámetro de un ejercicio aún no devengado en la fecha de corte.
  readonly provisional: boolean
}

export interface CausaIncompleto {
  readonly concepto: string
  readonly motivo: string
  readonly fundamentos: ReadonlyArray<EvidenciaId>
}

// `Calculado`: hay importe. `Incompleto`: falta un hecho o un parámetro y
// se nombra cuál; nunca se rellena con un valor de reserva.
// `FueraDeAlcance`: el supuesto no está modelado en este módulo.
export type Resultado<A> =
  | {
      readonly _tag: "Calculado"
      readonly valor: A
      readonly pasos: ReadonlyArray<Paso>
      readonly estado: EstadoVerificacion
      readonly provisional: boolean
    }
  | {
      readonly _tag: "Incompleto"
      readonly causas: readonly [
        CausaIncompleto,
        ...ReadonlyArray<CausaIncompleto>,
      ]
      readonly pasos: ReadonlyArray<Paso>
    }
  | { readonly _tag: "FueraDeAlcance"; readonly motivo: string }

export const estadoDeFundamentos = (
  fundamentos: ReadonlyArray<EvidenciaId>,
  esVerificada: (id: EvidenciaId) => boolean
): EstadoVerificacion =>
  fundamentos.length > 0 && fundamentos.every(esVerificada)
    ? "verificado_boe"
    : "pendiente_verificacion"

export const estadoDePasos = (
  pasos: ReadonlyArray<Paso>
): EstadoVerificacion =>
  pasos.every((paso) => paso.estado === "verificado_boe")
    ? "verificado_boe"
    : "pendiente_verificacion"

export const calculado = <A>(
  valor: A,
  pasos: ReadonlyArray<Paso>
): Resultado<A> => ({
  _tag: "Calculado",
  valor,
  pasos,
  estado: estadoDePasos(pasos),
  provisional: pasos.some((paso) => paso.provisional),
})

export const incompleto = <A>(
  causas: readonly [CausaIncompleto, ...ReadonlyArray<CausaIncompleto>],
  pasos: ReadonlyArray<Paso>
): Resultado<A> => ({ _tag: "Incompleto", causas, pasos })

export const fueraDeAlcance = <A>(motivo: string): Resultado<A> => ({
  _tag: "FueraDeAlcance",
  motivo,
})
