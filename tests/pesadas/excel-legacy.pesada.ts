// @effect-diagnostics effect/processEnv:off
// @effect-diagnostics effect/nodeBuiltinImport:off
import { createHash } from "node:crypto"

import { expect, it } from "@effect/vitest"

import {
  aniosFiscalesLegacy,
  construirTablaComparativaInflacionCompatible,
  construirTablaControlGeneralCompatible,
  construirTablaControlTramosIrpfCompatible,
  construirTablaDetalleAnualCompatible,
  type TablaCompatible,
} from "../../lib/dominio/compatibilidad-legacy/progresividad-frio"
import huellasMotor from "../fixtures/canonical-tabular-hashes.json"
import { hojasLegacy } from "../oraculo-legacy/calculo-salario-irpf"
import huellas from "../oraculo-legacy/huellas.json"
import { selladorDeHoja } from "../oraculo-legacy/sellar-hoja"

/** El Excel histórico y el motor redondean distinto en el medio céntimo. */
const TOLERANCIA_CENTIMOS = 1

/** Huella de las filas del motor, con los números a 2 decimales: la fija `canonical-tabular-hashes.json`. */
const selladorDelMotor = () => {
  const sha256 = createHash("sha256")
  let filas = 0
  return {
    fila: (celdas: ReadonlyArray<number | string>) => {
      sha256.update(`r:${celdas.length}\n`)
      for (const celda of celdas)
        sha256.update(
          typeof celda === "number"
            ? `n:${Math.round(Number(celda.toFixed(2)) * 100)}\u001f`
            : `s:${celda.length}:${celda}\u001f`
        )
      sha256.update("\n")
      filas++
    },
    cerrar: () => ({ filas, sha256: sha256.digest("hex") }),
  }
}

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
  const cabeceraMotor = selladorDelMotor()
  cabeceraMotor.fila(tabla.cabeceras)
  const selloMotor = selladorDelMotor()
  const filasMotor = tabla.filas[Symbol.iterator]()
  let numero = 1
  for (const fila of oraculo.filas) {
    sello.fila(fila)
    numero++
    const motor = filasMotor.next().value as
      | ReadonlyArray<number | string>
      | undefined
    if (motor !== undefined) selloMotor.fila(motor)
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
  // La tolerancia no deja mover un céntimo: las filas del motor también están selladas.
  const datosMotor = selloMotor.cerrar()
  expect({
    name: nombre,
    columns: tabla.cabeceras.length,
    dataRows: datosMotor.filas,
    headerHash: cabeceraMotor.cerrar().sha256,
    dataHash: datosMotor.sha256,
  }).toEqual(huellasMotor.sheets.find((hoja) => hoja.name === nombre))
  expect(sello.cerrar()).toEqual(
    huellas.hojas[nombre as keyof typeof huellas.hojas]
  )
})
