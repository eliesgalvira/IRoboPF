// @effect-diagnostics effect/strictEffectProvide:off
import { Effect } from "effect"
import { expect } from "@effect/vitest"

import { CompatibilidadSalarioLegacy } from "../../lib/dominio/compatibilidad-legacy/calculo-salario-legacy"
import { construirTablaDetalleAnualCompatible } from "../../lib/dominio/compatibilidad-legacy/progresividad-frio"
import type { AnioFiscal } from "../../lib/dominio/normativa/anio-fiscal"

export const sinPrecisionDecimal = <
  T extends { irpfFinalPrecisoEuros?: string | undefined },
>(
  desglose: T
) => {
  const resto = { ...desglose }
  delete resto.irpfFinalPrecisoEuros
  return resto
}

/** La liquidación legacy de 0 a 100.000 € brutos da las mismas cifras que el detalle anual. */
export const compararConDetalleAnual = (anio: AnioFiscal, pasoEuros: number) =>
  Effect.gen(function* () {
    const compatibilidad = yield* CompatibilidadSalarioLegacy
    const tabla = construirTablaDetalleAnualCompatible(anio, {
      salarioMinimoEuros: 0,
      salarioMaximoEuros: 100_000,
      pasoEuros,
    })
    let salarioEuros = 0
    for (const fila of tabla.filas) {
      const centimos = (cabecera: string) =>
        Math.round(Number(fila[tabla.cabeceras.indexOf(cabecera)]) * 100)
      const salarioBrutoAnualCentimos = centimos("Salario Bruto")
      expect(salarioBrutoAnualCentimos).toBe(salarioEuros * 100)
      salarioEuros += pasoEuros
      const resultado = yield* compatibilidad.calcular({
        anio,
        salarioBrutoAnualCentimos,
      })
      expect(sinPrecisionDecimal(resultado)).toEqual({
        salarioBrutoAnualCentimos,
        cotizacionEmpresarialCentimos: centimos("Cot. Soc. Empresa"),
        costeLaboralCentimos: centimos("Coste Laboral"),
        cotizacionTrabajadorCentimos: centimos("Cot. Soc. Trab."),
        irpfFinalCentimos: centimos("IRPF Final"),
        salarioNetoAnualCentimos: centimos("Salario Neto"),
      })
    }
    // Sin saltos ni filas de menos: la siguiente ya pasaría del máximo.
    expect(salarioEuros).toBe(100_000 + pasoEuros)
  }).pipe(Effect.provide(CompatibilidadSalarioLegacy.layer))
