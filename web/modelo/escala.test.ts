// Cada prueba es un punto de entrada de Effect: provee ella misma la capa del catálogo.
// @effect-diagnostics effect/strictEffectProvide:off
/**
 * La cuenta de la escala que se enseña tiene que ser una igualdad verdadera
 * con los operandos que publica la norma, también donde la escala salta.
 */
import Decimal from "decimal.js"
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"

import { CatalogoNormativo } from "@/lib/catalogo/catalogo-normativo"
import type { AnioFiscal } from "@/lib/dominio/normativa/anio-fiscal"

import { conEjercicio, conResidencia, conSalario } from "./caso"
import { casoInicial } from "./casos"
import { MENOS } from "./dinero"
import { aritmeticaDeEscala, tramosDeNodo } from "./escala"
import { liquidarCaso } from "./motor"

const numero = (texto: string) =>
  new Decimal(texto.replaceAll(".", "").replace(",", ".").replace(MENOS, "-"))

const CIFRA = String.raw`(−?[\d.]+,\d+)`
const TIPO = String.raw`([\d,]+)\s%`
const CON_ANCLAJE = new RegExp(
  String.raw`^${CIFRA} \+ \(${CIFRA} ${MENOS} ${CIFRA}\) × ${TIPO} = ${CIFRA}$`,
  "u"
)

/** Evalúa el lado izquierdo de la cuenta tal como se lee en pantalla. */
const ladoIzquierdo = (cuenta: string) => {
  const m = CON_ANCLAJE.exec(cuenta)
  if (m === null) throw new Error(`cuenta sin anclaje: ${cuenta}`)
  const [, anclaje, base, referencia, tipo, resultado] = m
  return {
    valor: numero(anclaje!).plus(
      numero(base!).minus(numero(referencia!)).times(numero(tipo!)).div(100)
    ),
    resultado: numero(resultado!),
  }
}

const escalaAutonomica = Effect.fn("prueba.escalaAutonomica")(function* (
  salario: bigint
) {
  const caso = conResidencia(
    conEjercicio(
      conSalario(casoInicial("sueldo"), salario),
      2022 as AnioFiscal
    ),
    "murcia"
  )
  const l = yield* liquidarCaso(caso).pipe(
    Effect.provide(CatalogoNormativo.layer)
  )
  if (l._tag !== "Liquidada") return yield* Effect.die(new Error("no liquida"))
  const t = tramosDeNodo(
    l.liquidacion,
    "cuota_general.escala_sobre_base_autonomica"
  )
  if (t === null) return yield* Effect.die(new Error("sin tramos"))
  return t
})

describe("cuenta de la escala con un salto legal", () => {
  // Artículo único del Decreto-ley 4/2022 de Murcia (BORM-s-2022-90296):
  // las bases superiores a 60.000 € pagan 8.716,67 € más el 22,70 % del
  // exceso; en 60.000 € justos sigue la cuota acumulada, 8.625,8332 €.
  it.effect(
    "Murcia 2022: la cuenta enseñada es la del segmento en los dos lados de 60.000 €",
    () =>
      Effect.gen(function* () {
        const filas: Array<ReadonlyArray<string>> = []
        for (const salario of [6_515_421n, 6_515_422n, 6_515_423n]) {
          const t = yield* escalaAutonomica(salario)
          const cuenta = aritmeticaDeEscala(t)
          if (cuenta === null) throw new Error(`sin cuenta en ${salario}`)
          const { valor, resultado } = ladoIzquierdo(cuenta)
          // La igualdad es exacta y da el importe del motor.
          expect(valor.eq(resultado)).toBe(true)
          expect(resultado.eq(t.exacto)).toBe(true)
          // Cuotas de tramo y saltos suman el importe del motor, y cada
          // cuota de tramo es su base por su tipo.
          const suma = t.tramos.reduce(
            (s, tramo) => s.plus(tramo.cuota ?? 0).plus(tramo.salto ?? 0),
            new Decimal(0)
          )
          expect(suma.eq(t.exacto)).toBe(true)
          for (const tramo of t.tramos)
            if (tramo.cuota !== null)
              expect(
                tramo.cuota.eq(tramo.base.times(tramo.tipo).div(100))
              ).toBe(true)
          const ultimo = t.tramos[4]!
          filas.push([
            t.base.toFixed(2),
            t.exacto.toString(),
            ultimo.salto?.toString() ?? "-",
          ])
        }
        expect(filas).toEqual([
          ["59999.99", "8625.831378", "-"],
          ["60000.00", "8625.8332", "-"],
          ["60000.01", "8716.67227", "90.8368"],
        ])
        const t = yield* escalaAutonomica(6_515_423n)
        expect(aritmeticaDeEscala(t)?.replace(/\s/gu, " ")).toBe(
          `8.716,67 + (60.000,01 ${MENOS} 60.000,00) × 22,7 % = 8.716,67227`
        )
      })
  )
})
