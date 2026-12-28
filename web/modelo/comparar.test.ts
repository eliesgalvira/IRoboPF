// Cada prueba es un punto de entrada de Effect: provee ella misma la capa del catálogo.
// @effect-diagnostics effect/strictEffectProvide:off
/**
 * Signo de la comparación: el resultado se lee en el sentido de la columna
 * principal y su diferencia, desde el ciudadano (positiva si el caso le deja
 * mejor que la referencia). El resto de filas, el caso menos la referencia.
 * Auditar usa la misma regla con la declaración frente a la ley.
 */
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"

import { CatalogoNormativo } from "@/lib/catalogo/catalogo-normativo"
import type { DeduccionesEstatalesCorte1 } from "@/lib/dominio/irpf/liquidar-corte1"

import {
  conEjercicio,
  conHechos,
  conNumeroDeHijos,
  conSalario,
  hechosDe,
} from "./caso"
import { casoInicial } from "./casos"
import {
  casoDeReferencia,
  celda,
  comparar,
  fraseDelResultado,
  lecturaDelResultado,
} from "./comparar"
import { formatearEuros } from "./dinero"
import { FILA_CIERRE, FILA_RESULTADO, type Fila, filasDeLaHoja } from "./hoja"
import { liquidarCaso } from "./motor"

const fila = (clave: string, centimos: bigint): Fila => ({
  clave,
  etiqueta: "",
  simbolo: "",
  casilla: null,
  operador: "=",
  centimos,
  unidad: "euros",
  grupo: null,
  abre: null,
  fuerte: false,
  antes: "nada",
  origen: { _tag: "Nodo", nodo: FILA_CIERRE },
  campo: null,
})

describe("retenciones que no se pudieron simular", () => {
  // En 2024 el tipo de retención depende de la fecha del pago, que la hoja no tiene: su precarga no sale.
  it.effect(
    "frente a un año sin retención simulada se compara la cuota, no las retenciones ni el resultado",
    () =>
      Effect.gen(function* () {
        const caso = casoInicial("sueldo")
        const con2024 = yield* comparar(caso, { _tag: "Ejercicio", anio: 2024 })
        if (con2024._tag !== "Comparada") throw new Error("sin comparar")
        expect(con2024.sinRetenciones?.columna).toBe("referencia")
        expect(con2024.porFila.has(FILA_CIERRE)).toBe(true)
        expect(con2024.porFila.has(FILA_RESULTADO)).toBe(false)
        expect(con2024.porFila.has("cierre.total_pagos_a_cuenta")).toBe(false)

        const con2019 = yield* comparar(caso, { _tag: "Ejercicio", anio: 2019 })
        if (con2019._tag !== "Comparada") throw new Error("sin comparar")
        expect(con2019.sinRetenciones).toBeNull()
        expect(con2019.porFila.has(FILA_RESULTADO)).toBe(true)
      }).pipe(Effect.provide(CatalogoNormativo.layer))
  )

  it.effect(
    "si es el caso el que no tiene retención simulada, tampoco se compara su resultado",
    () =>
      Effect.gen(function* () {
        const caso = conEjercicio(casoInicial("sueldo"), 2024)
        const propia = yield* liquidarCaso(caso)
        if (propia._tag !== "Liquidada") throw new Error("sin liquidar")
        expect(propia.precargas.retencion?._tag).toBe("NoSimulada")
        const con2019 = yield* comparar(
          caso,
          { _tag: "Ejercicio", anio: 2019 },
          propia.precargas.retencion
        )
        if (con2019._tag !== "Comparada") throw new Error("sin comparar")
        expect(con2019.sinRetenciones?.columna).toBe("caso")
        expect(con2019.porFila.has(FILA_RESULTADO)).toBe(false)
        expect(con2019.porFila.has(FILA_CIERRE)).toBe(true)
        // La cuota diferencial no tiene fila en la hoja, pero también sale de las
        // retenciones: la lente tampoco la compara.
        const sinComparar = con2019.sinRetenciones?.nodos
        expect(sinComparar?.has("cierre.cuota_diferencial")).toBe(true)
        expect(sinComparar?.has(FILA_RESULTADO)).toBe(true)
        expect(sinComparar?.has(FILA_CIERRE)).toBe(false)
      }).pipe(Effect.provide(CatalogoNormativo.layer))
  )
})

describe("signo de la comparación", () => {
  it("a devolver 558,24 frente a 1.146,18 de la referencia: −587,94", () => {
    const c = celda(fila(FILA_RESULTADO, -55_824n), -114_618n)
    expect(
      [c.principal, c.referencia, c.diferencia].map((x) =>
        formatearEuros(x ?? 0n, { signo: "siempre" })
      )
    ).toEqual(["+558,24", "+1.146,18", "−587,94"])
  })

  it("frente a una referencia que devuelve menos, la diferencia es positiva", () => {
    expect(celda(fila(FILA_RESULTADO, -55_824n), -18_832n).diferencia).toBe(
      36_992n
    )
  })

  it("una referencia que sale a ingresar se lee negativa en la columna de devolver", () => {
    const c = celda(fila(FILA_RESULTADO, -28_549n), 1_559n)
    expect(c.referencia).toBe(-1_559n)
    expect(c.diferencia).toBe(30_108n)
  })

  it("ingresar 358,44 € más que la referencia deja peor: negativa", () => {
    const c = celda(fila(FILA_RESULTADO, 435_844n), 400_000n)
    expect(c.principal).toBe(435_844n)
    expect(c.diferencia).toBe(-35_844n)
  })

  it("la diferencia del resultado se dice en palabras desde el ciudadano", () => {
    const frase = (contrastada: bigint, frente: bigint) => {
      const lectura = lecturaDelResultado(contrastada, frente)
      return lectura === null
        ? null
        : fraseDelResultado(lectura, formatearEuros(lectura.centimos))
    }
    // A ingresar 4.358,44 frente a 4.216,78: en la hoja −141,66.
    expect(frase(435_844n, 421_678n)).toBe("Pagas 141,66 más")
    expect(frase(421_678n, 435_844n)).toBe("Pagas 141,66 menos")
    // A devolver 1.796,87 frente a 2.213,87: en la hoja −417,00.
    expect(frase(-179_687n, -221_387n)).toBe("Te devuelven 417,00 menos")
    expect(frase(-28_549n, -6_401n)).toBe("Te devuelven 221,48 más")
    // Una devuelve y la otra ingresa: no hay un «más» que valga para las dos.
    expect(frase(-28_549n, 1_559n)).toBe("Sales 301,08 mejor")
    expect(frase(1_559n, -28_549n)).toBe("Sales 301,08 peor")
    expect(frase(-28_549n, -28_549n)).toBeNull()
  })

  it("el resto de filas: propia menos referencia", () => {
    expect(celda(fila(FILA_CIERRE, 407_971n), 420_000n).diferencia).toBe(
      -12_029n
    )
  })

  it.effect(
    "sueldo de Madrid frente a Cataluña, con el motor: la columna y la diferencia cuadran con lo que se ve",
    () =>
      Effect.gen(function* () {
        const caso = casoInicial("sueldo")
        const propia = yield* liquidarCaso(caso)
        const otra = yield* comparar(caso, {
          _tag: "Comunidad",
          residencia: "catalunya",
        })
        if (propia._tag !== "Liquidada" || otra._tag !== "Comparada")
          throw new Error("sin liquidar")
        const resultado = filasDeLaHoja(propia.grafo, propia.casoEfectivo).find(
          (f) => f.clave === FILA_RESULTADO
        )!
        const c = celda(resultado, otra.porFila.get(FILA_RESULTADO)!.centimos)
        expect(c.principal).toBe(28_549n)
        expect(c.diferencia).toBe(c.principal - c.referencia!)
        expect(c.referencia! < c.principal).toBe(c.diferencia! > 0n)
      }).pipe(Effect.provide(CatalogoNormativo.layer))
  )
})

describe("lo que no se lleva a otro año ni a otra comunidad", () => {
  // Un JSON de Madrid de 2025 con 1.029 € de deducciones autonómicas calculadas fuera.
  const conAjenas = conHechos(
    conSalario(casoInicial("sueldo"), 3_087_000n),
    (h) => ({
      ...h,
      deduccionesEstatales: {
        ajenas: {
          articulo68EstatalCentimos: 0,
          articulo68AutonomicaCentimos: 0,
          autonomicasCentimos: 102_900,
        },
      },
    })
  )

  it("deducciones declaradas de este ejercicio: no se comparan con otro año", () => {
    expect(
      casoDeReferencia(conAjenas, { _tag: "Ejercicio", anio: 2024 })._tag
    ).toBe("NoComparable")
  })

  it("deducciones autonómicas de su comunidad: no se comparan con otra", () => {
    expect(
      casoDeReferencia(conAjenas, { _tag: "Comunidad", residencia: "aragon" })
        ._tag
    ).toBe("NoComparable")
  })

  it("deducciones estatales sin importes: se comparan como si no estuvieran", () => {
    const con = (deduccionesEstatales: DeduccionesEstatalesCorte1) =>
      casoDeReferencia(
        conHechos(casoInicial("sueldo"), (h) => ({
          ...h,
          deduccionesEstatales,
        })),
        { _tag: "Ejercicio", anio: 2024 }
      )._tag
    expect([
      con({}),
      con({
        donativos: {
          ley49: [],
          fundacionesNoLey49Centimos: 0,
          partidosPoliticosCentimos: 0,
        },
      }),
    ]).toEqual(["Caso", "Caso"])
  })

  it("las rentas de un hijo pasan a euros del año comparado, como el sueldo; su adopción, al mismo año de distancia", () => {
    // 28.000 €, 8.000 € netos y 9.000 € brutos de 2025 son 22.921,51 €, 6.549,00 € y 7.367,63 € de 2019.
    const caso = conHechos(conNumeroDeHijos(casoInicial("sueldo"), 1), (h) => ({
      ...h,
      descendientes: h.descendientes.map((d) => ({
        ...d,
        rentasAnualesExcluidasExentasCentimos: 800_000,
        rentasBrutasAnualesCentimos: 900_000,
        adopcionOAcogimiento: { ejercicioInscripcion: 2024 },
      })),
    }))
    const r = casoDeReferencia(caso, { _tag: "Ejercicio", anio: 2019 })
    if (r._tag !== "Caso") throw new Error(r.motivo)
    const h = hechosDe(r.caso.entrada)
    expect([
      h.trabajo?.rendimientoIntegroCentimos,
      h.descendientes[0]?.rentasAnualesExcluidasExentasCentimos,
      h.descendientes[0]?.rentasBrutasAnualesCentimos,
      h.descendientes[0]?.adopcionOAcogimiento?.ejercicioInscripcion,
    ]).toEqual([2_292_151, 654_900, 736_763, 2018])
  })
})
