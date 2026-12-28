// @effect-diagnostics effect/processEnv:off
import { expect, it } from "@effect/vitest"

import {
  aniosFiscalesLegacy,
  construirTablaComparativaInflacionCompatible,
  construirTablaControlGeneralCompatible,
  construirTablaControlTramosIrpfCompatible,
  construirTablaDetalleAnualCompatible,
  type TablaCompatible,
} from "../../lib/dominio/compatibilidad-legacy/progresividad-frio"
import { hojasLegacy } from "../oraculo-legacy/calculo-salario-irpf"
import huellas from "../oraculo-legacy/huellas.json"
import { selladorDeHoja } from "../oraculo-legacy/sellar-hoja"

/** El Excel histórico y el motor redondean distinto en el medio céntimo. */
const TOLERANCIA_CENTIMOS = 1

const nombre = process.env.HOJA_LEGACY!

const TABLAS: Readonly<Record<string, () => TablaCompatible>> = {
  CONTROL_GENERAL: construirTablaControlGeneralCompatible,
  CONTROL_TRAMOS_IRPF: construirTablaControlTramosIrpfCompatible,
  COMPARATIVA_INFLACION: construirTablaComparativaInflacionCompatible,
  ...Object.fromEntries(
    aniosFiscalesLegacy.map((anio) => [
      `DAT_${anio}`,
      () => construirTablaDetalleAnualCompatible(anio),
    ])
  ),
}

it(`${nombre}: el oráculo reproduce el Excel histórico y el motor, el oráculo`, () => {
  const oraculo = hojasLegacy().find((hoja) => hoja.nombre === nombre)!
  const tabla = TABLAS[nombre]!()
  expect(tabla.cabeceras).toEqual(oraculo.cabeceras)

  const sello = selladorDeHoja()
  sello.fila(oraculo.cabeceras)
  const filasMotor = tabla.filas[Symbol.iterator]()
  let numero = 1
  for (const fila of oraculo.filas) {
    sello.fila(fila)
    numero++
    const motor = filasMotor.next().value as
      | ReadonlyArray<number | string>
      | undefined
    const iguales =
      motor?.length === fila.length &&
      fila.every((celda, i) =>
        typeof celda === "number" && typeof motor[i] === "number"
          ? Math.abs(Math.round(celda * 100) - Math.round(motor[i] * 100)) <=
            TOLERANCIA_CENTIMOS
          : celda === motor[i]
      )
    if (!iguales) expect.fail(motor, fila, `${nombre}, fila ${numero}`)
  }
  expect(filasMotor.next().done).toBe(true)
  expect(sello.cerrar()).toEqual(
    huellas.hojas[nombre as keyof typeof huellas.hojas]
  )
})
