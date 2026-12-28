// Ayudas compartidas por las pruebas del módulo de autónomos.
import Decimal from "decimal.js"
import { expect } from "vitest"

import type { SerieParametro } from "../../lib/dominio/irpf/autonomos/parametro"
import { buscarFundamento } from "../../lib/dominio/irpf/autonomos/registro"
import type { DatosRendimiento } from "../../lib/dominio/irpf/autonomos/rendimiento-neto"
import {
  diasDelMes,
  type MesProvisional,
} from "../../lib/dominio/irpf/autonomos/reta"
import type { Paso, Resultado } from "../../lib/dominio/irpf/autonomos/traza"

export const d = (valor: Decimal.Value): Decimal => new Decimal(valor)

export const expectImporte = (real: Decimal, esperado: Decimal.Value): void => {
  expect(real.toString()).toBe(d(esperado).toString())
}

// Todo paso cita al menos un fundamento y todos están registrados.
export const comprobarTraza = (pasos: ReadonlyArray<Paso>): void => {
  for (const paso of pasos) {
    expect(paso.fundamentos.length, paso.id).toBeGreaterThan(0)
    for (const id of paso.fundamentos) {
      expect(buscarFundamento(id), `${paso.id} → ${id}`).toBeDefined()
    }
  }
}

export const calculado = <A>(resultado: Resultado<A>) => {
  if (resultado._tag !== "Calculado") {
    throw new Error(
      `Se esperaba Calculado y llegó ${resultado._tag}: ${JSON.stringify(
        resultado._tag === "Incompleto" ? resultado.causas : resultado.motivo
      )}`
    )
  }
  comprobarTraza(resultado.pasos)
  return resultado
}

export const paso = (pasos: ReadonlyArray<Paso>, id: string): Paso => {
  const encontrado = pasos.find((candidato) => candidato.id === id)
  if (encontrado === undefined) throw new Error(`Sin paso ${id}`)
  return encontrado
}

export type Actividad = Omit<DatosRendimiento, "ejercicio" | "periodo">

export const actividad = (cambios: Partial<Actividad>): Actividad => ({
  territorio: "general",
  modalidad: "simplificada",
  regimenIva: "con-deduccion-plena",
  ingresos: d(0),
  gastos: [],
  cuotasSeguridadSocial: d(0),
  primasSeguroEnfermedad: [],
  suministrosVivienda: null,
  manutencion: [],
  amortizaciones: [],
  optaReduccionArt32_2: false,
  ...cambios,
})

export const datosRendimiento = (
  cambios: Partial<DatosRendimiento>
): DatosRendimiento => ({
  ejercicio: 2024,
  periodo: { _tag: "Anual" },
  ...actividad({}),
  ...cambios,
})

export const gasto = (
  concepto: string,
  base: Decimal.Value,
  cuotaIva: Decimal.Value = 0
) => ({ concepto, base: d(base), cuotaIva: d(cuotaIva) })

// Meses completos de alta desde enero, con todos sus días regularizables.
export const mesesCompletos = (
  ejercicio: number,
  bases: ReadonlyArray<Decimal.Value>
): ReadonlyArray<MesProvisional> =>
  bases.map((base, indice) => ({
    mes: indice + 1,
    baseProvisional: d(base),
    diasRegularizables: diasDelMes(ejercicio, indice + 1),
  }))

export const doceMeses = (
  ejercicio: number,
  base: Decimal.Value
): ReadonlyArray<MesProvisional> =>
  mesesCompletos(
    ejercicio,
    Array.from({ length: 12 }, () => base)
  )

// Retira temporalmente los tramos de una serie para simular una laguna del
// catálogo; los restaura al terminar.
export const sinTramos = <A>(serie: SerieParametro, ejecutar: () => A): A => {
  const mutable = serie as { tramos: SerieParametro["tramos"] }
  const original = mutable.tramos
  mutable.tramos = []
  try {
    return ejecutar()
  } finally {
    mutable.tramos = original
  }
}
