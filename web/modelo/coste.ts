/**
 * Del coste laboral al neto, para el caso de la hoja: lo que paga la empresa
 * por el salario y en qué se queda. Todo en céntimos.
 *
 * - Cotización de la empresa: la del repositorio sobre el salario íntegro
 *   con la base máxima del ejercicio, redondeada al céntimo por la mitad
 *   hacia arriba (el mismo cálculo que precarga la del trabajador).
 * - Gastos pagados del trabajo, IRPF y neto: las partes de la cifra «neto
 *   anual» de la hoja, sin rehacer ninguna cuenta.
 *
 * Solo se reparte el salario de un caso cuyos únicos ingresos son el
 * salario: el IRPF de una declaración con más rentas es uno para todas y no
 * hay ley que diga qué parte es del salario.
 */
import type Decimal from "decimal.js"

import type { EdicionBoe } from "@/lib/dominio/irpf/autonomos/evidencia"
import { liquidarHalfUp } from "@/lib/dominio/irpf/cuota-diferencial/redondeo"
import { calcularDesgloseCotizacionesSociales } from "@/lib/dominio/laboral/cotizaciones-sociales"
import type { AnioFiscal } from "@/lib/dominio/normativa/anio-fiscal"

import type { Derivada, Parte } from "./derivadas"
import { centimosDeDecimal, decimalDeCentimos } from "./dinero"
import { ORDENES_COTIZACION } from "./motor"

export interface CotizacionEmpresa {
  readonly centimos: bigint
  readonly exacto: Decimal
  readonly empateMedioCentimo: boolean
  readonly salario: Decimal
  readonly baseCotizacion: Decimal
  readonly ordinaria: Decimal
  readonly mei: Decimal
  readonly solidaridad: Decimal
  /** La del trabajador en el mismo régimen general, para contrastarla con la de la hoja. */
  readonly trabajadorRegimen: bigint
  readonly fuente: EdicionBoe | null
}

export const cotizacionEmpresa = (
  salario: bigint,
  ejercicio: AnioFiscal
): CotizacionEmpresa => {
  const bruto = decimalDeCentimos(salario)
  const d = calcularDesgloseCotizacionesSociales({
    salarioBrutoAnual: bruto,
    anio: ejercicio,
  })
  const importe = liquidarHalfUp(d.cotizacionEmpresarial)
  return {
    centimos: centimosDeDecimal(importe.liquidado),
    exacto: importe.exacto,
    empateMedioCentimo: importe.empateMedioCentimo,
    salario: bruto,
    baseCotizacion: d.baseOrdinaria,
    ordinaria: d.cotizacionEmpresarialOrdinaria,
    mei: d.meiEmpresarial,
    solidaridad: d.solidaridadEmpresarial,
    trabajadorRegimen: centimosDeDecimal(
      liquidarHalfUp(d.cotizacionTrabajador).liquidado
    ),
    fuente: ORDENES_COTIZACION[ejercicio] ?? null,
  }
}

export type IdParteCoste = "neto" | "irpf" | "otros" | "trabajador" | "empresa"

export interface ParteCoste {
  readonly id: IdParteCoste
  readonly centimos: bigint
  /** Parte de la cifra «neto anual» de la que sale, si sale de ella. */
  readonly parte: Parte | null
}

export type Coste =
  | {
      readonly _tag: "Repartido"
      readonly salario: bigint
      readonly empresa: CotizacionEmpresa
      readonly coste: bigint
      /** En el orden de la barra; suman exactamente `coste`. */
      readonly partes: ReadonlyArray<ParteCoste>
    }
  | {
      /** Hay más rentas que el salario: solo el coste laboral, sin repartir el IRPF. */
      readonly _tag: "ConOtrasRentas"
      readonly salario: bigint
      readonly empresa: CotizacionEmpresa
      readonly coste: bigint
    }
  | { readonly _tag: "SinSalario" }
  | { readonly _tag: "NoDisponible"; readonly motivo: string }

export const costeDelCaso = (
  salario: bigint | null,
  ejercicio: AnioFiscal,
  neto: Derivada,
  /** Cotización del trabajador que lleva la hoja, una parte de sus gastos pagados del trabajo. */
  cotizacion: bigint | null
): Coste => {
  if (salario === null || salario === 0n) return { _tag: "SinSalario" }
  const empresa = cotizacionEmpresa(salario, ejercicio)
  const coste = salario + empresa.centimos
  if (neto._tag === "NoDisponible")
    return { _tag: "NoDisponible", motivo: neto.motivo }
  const [ingreso, ...otros] = neto.ingresos
  const [gastos, ...otrosGastos] = neto.gastos
  const soloSalario =
    ingreso !== undefined &&
    otros.length === 0 &&
    ingreso.fila === "trabajo.rendimiento_integro" &&
    otrosGastos.length === 0 &&
    neto.valor._tag === "Euros"
  if (!soloSalario) return { _tag: "ConOtrasRentas", salario, empresa, coste }
  const pagados = gastos?.centimos ?? 0n
  const cotizado =
    cotizacion !== null && cotizacion >= 0n && cotizacion <= pagados
      ? cotizacion
      : pagados
  const partes: ReadonlyArray<ParteCoste> = [
    {
      id: "neto",
      centimos: neto.valor._tag === "Euros" ? neto.valor.centimos : 0n,
      parte: null,
    },
    { id: "irpf", centimos: neto.cuota.centimos, parte: neto.cuota },
    ...(pagados > cotizado
      ? [
          {
            id: "otros" as const,
            centimos: pagados - cotizado,
            parte: gastos ?? null,
          },
        ]
      : []),
    { id: "trabajador", centimos: cotizado, parte: gastos ?? null },
    { id: "empresa", centimos: empresa.centimos, parte: null },
  ]
  return { _tag: "Repartido", salario, empresa, coste, partes }
}
