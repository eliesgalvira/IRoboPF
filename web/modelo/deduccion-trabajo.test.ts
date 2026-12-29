// Cada prueba es un punto de entrada de Effect: provee ella misma la capa del catálogo.
// @effect-diagnostics effect/strictEffectProvide:off
/**
 * La deducción por obtención de rendimientos del trabajo (DA 61.ª LIRPF) en
 * la liquidación de la hoja. Las cifras esperadas salen del texto de la DA
 * 61.ª (Ley 5/2025 y RDL 5/2026) y del Manual de Renta 2025:
 *
 * - 2025: 340 € hasta 16.576 € de rendimientos íntegros, 340 − 0,2 × (RIT −
 *   16.576) hasta 18.276 € (excluido) y nada desde ahí.
 * - 2026: 590,89 € hasta 17.094 €, 590,89 − 0,2 × (RIT − 17.094) hasta
 *   20.048,45 € (excluido).
 * - Nada si las rentas distintas superan 6.500 €, por su neto (Manual).
 * - Límite: la cuota íntegra general en proporción a los rendimientos del
 *   trabajo. Sin otras rentas, toda la cuota (Manual, ejemplo 1).
 */
import { describe, expect, it } from "@effect/vitest"
import { Effect } from "effect"

import { CatalogoNormativo } from "@/lib/catalogo/catalogo-normativo"
import type { AnioFiscal } from "@/lib/dominio/normativa/anio-fiscal"

import {
  type Caso,
  alternarDespliegue,
  conEjercicio,
  conResidencia,
  conSalario,
  escribirCampo,
} from "./caso"
import { casoInicial } from "./casos"
import { comparar } from "./comparar"
import { NODO_DEDUCCION_TRABAJO } from "./deduccion-trabajo"
import { centimosDeDecimal } from "./dinero"
import { filasDeFormula, formulaDeNodo, indices } from "./formula"
import { FILA_CIERRE, filasDeLaHoja } from "./hoja"
import { liquidarCaso, liquidarSinMarginal } from "./motor"

const TOTAL = "cierre.cuota_liquida_incrementada_total"

const liquidar = Effect.fn("prueba.liquidar")(function* (caso: Caso) {
  const l = yield* liquidarCaso(caso).pipe(
    Effect.provide(CatalogoNormativo.layer)
  )
  if (l._tag !== "Liquidada")
    return yield* Effect.die(new Error(l.motivo.codigo))
  const cifra = (id: string) =>
    l.grafo.porId[id as typeof NODO_DEDUCCION_TRABAJO]?.cifra.centimos ?? null
  return {
    ...l,
    deduccion: cifra(NODO_DEDUCCION_TRABAJO),
    total: cifra(TOTAL)!,
    resultante: cifra(FILA_CIERRE)!,
    cuotaGeneral:
      cifra("cuota_general.estatal")! + cifra("cuota_general.autonomica")!,
    fila: filasDeLaHoja(l.grafo, l.casoEfectivo).find(
      (f) => f.clave === NODO_DEDUCCION_TRABAJO
    ),
  }
})

const sueldo = (salario: bigint, ejercicio: AnioFiscal = 2025) =>
  conEjercicio(conSalario(casoInicial("sueldo"), salario), ejercicio)

const conAlquiler = (caso: Caso, ingresos: bigint, gastos: bigint) =>
  escribirCampo(
    escribirCampo(
      alternarDespliegue(caso, "alquiler"),
      "alquiler.ingresos",
      ingresos
    ),
    "alquiler.gastos",
    gastos
  )

describe("deducción por obtención de rendimientos del trabajo (DA 61.ª)", () => {
  // [ejercicio, salario, deducción por los rendimientos íntegros]
  const tramo: ReadonlyArray<readonly [AnioFiscal, bigint, bigint]> = [
    [2025, 1_700_000n, 25_520n], // 340 − 0,2 × 424
    [2025, 1_827_500n, 20n], // 340 − 0,2 × 1.699
    [2026, 1_800_000n, 40_969n], // 590,89 − 0,2 × 906
  ]
  for (const [ejercicio, salario, esperada] of tramo)
    it.effect(
      `dentro del tramo: ${ejercicio}, ${salario / 100n} € → ${esperada} céntimos`,
      () =>
        Effect.gen(function* () {
          const l = yield* liquidar(sueldo(salario, ejercicio))
          expect(l.deduccion).toBe(esperada)
          expect(l.resultante).toBe(l.total - esperada)
          expect(l.fila?.operador).toBe("−")
          expect(l.fila?.casilla).toBe(ejercicio === 2025 ? "0414" : null)
        })
    )

  // Por debajo del tramo la cuantía máxima supera la cuota: la limita la
  // cuota íntegra general entera y el sueldo no paga IRPF.
  const limitadas: ReadonlyArray<readonly [AnioFiscal, bigint]> = [
    [2025, 1_600_000n],
    [2025, 1_657_600n],
    [2026, 1_709_400n],
  ]
  for (const [ejercicio, salario] of limitadas)
    it.effect(`la limita la cuota: ${ejercicio}, ${salario / 100n} €`, () =>
      Effect.gen(function* () {
        const l = yield* liquidar(sueldo(salario, ejercicio))
        expect(l.cuotaGeneral).toBeGreaterThan(0n)
        expect(l.deduccion).toBe(l.cuotaGeneral)
        expect(l.resultante).toBe(0n)
      })
    )

  // En el umbral, fuera del tramo, en años sin la deducción y con rentas
  // distintas de más de 6.500 € (alquiler de 10.800 − 2.350 €), no hay fila.
  const sin: ReadonlyArray<readonly [string, Caso]> = [
    ["umbral de 2025", sueldo(1_827_600n)],
    ["umbral de 2026", sueldo(2_004_845n, 2026)],
    ["2024", sueldo(1_700_000n, 2024)],
    ["2019", sueldo(1_700_000n, 2019)],
    [
      "alquiler de 8.450 € netos",
      alternarDespliegue(sueldo(1_700_000n), "alquiler"),
    ],
    [
      "actividad de 17.356 € netos",
      alternarDespliegue(sueldo(1_700_000n), "actividad"),
    ],
    ["sin rendimientos del trabajo", casoInicial("arquitecto-tecnico")],
  ]
  for (const [nombre, caso] of sin)
    it.effect(`no se aplica: ${nombre}`, () =>
      Effect.gen(function* () {
        const l = yield* liquidar(caso)
        expect(l.deduccion).toBeNull()
        expect(l.fila).toBeUndefined()
        expect(l.deduccionTrabajo).toBeNull()
        expect(l.resultante).toBe(l.total)
      })
    )

  it.effect(
    "las rentas distintas cuentan por su neto: 8.000 € de alquiler con 3.000 € de gastos",
    () =>
      Effect.gen(function* () {
        const l = yield* liquidar(
          conAlquiler(sueldo(1_700_000n), 800_000n, 300_000n)
        )
        expect(l.deduccion).toBe(25_520n)
        expect(l.deduccionTrabajo?.otrasLecturas).toBe(true)
      })
  )

  it.effect(
    "los gastos del trabajo no cambian la cuantía, que va por el íntegro",
    () =>
      Effect.gen(function* () {
        const l = yield* liquidar(
          conSalario(casoInicial("sindical"), 1_700_000n)
        )
        expect(l.deduccion).toBe(25_520n)
      })
  )

  it.effect("el límite es la cuota general: la del ahorro no se deduce", () =>
    Effect.gen(function* () {
      const conAhorro = yield* liquidar(
        alternarDespliegue(sueldo(1_700_000n), "ahorro")
      )
      expect(conAhorro.deduccion).toBe(25_520n)
      const sinCuotaGeneral = yield* liquidar(
        alternarDespliegue(sueldo(1_500_000n), "ahorro")
      )
      expect(sinCuotaGeneral.cuotaGeneral).toBe(0n)
      expect(sinCuotaGeneral.total).toBeGreaterThan(0n)
      expect(sinCuotaGeneral.deduccion).toBeNull()
    })
  )

  it.effect(
    "si la lectura de la ley cambia la deducción, el caso no se liquida",
    () =>
      Effect.gen(function* () {
        // 15.000 € de sueldo y 3.000 € netos de alquiler: el límite depende de
        // qué rendimientos netos del trabajo se cuenten.
        const l = yield* liquidarCaso(
          conAlquiler(sueldo(1_500_000n), 400_000n, 100_000n)
        ).pipe(Effect.provide(CatalogoNormativo.layer))
        expect(l._tag).toBe("NoLiquidada")
        if (l._tag === "NoLiquidada")
          expect(l.motivo.codigo).toBe("DeduccionTrabajoNoDeterminada")
      })
  )

  it.effect("en el tramo, cada euro más pierde 20 céntimos de deducción", () =>
    Effect.gen(function* () {
      const l = yield* liquidar(sueldo(1_700_000n))
      if (l.marginal._tag !== "Calculado") throw new Error(l.marginal._tag)
      const mas = yield* liquidarSinMarginal(
        conSalario(l.casoEfectivo, 1_700_000n + l.marginal.incrementoCentimos)
      ).pipe(Effect.provide(CatalogoNormativo.layer))
      if (mas._tag !== "Liquidada") throw new Error(mas.motivo.codigo)
      const totalMas = mas.grafo.porId[TOTAL]!.cifra.centimos
      expect(
        l.marginal.cuotaIncrementadaCentimos - l.marginal.cuotaCentimos
      ).toBe(totalMas - l.total + l.marginal.incrementoCentimos / 5n)
    })
  )

  it.effect("la referencia de Comparar también la pide", () =>
    Effect.gen(function* () {
      const caso = sueldo(1_700_000n)
      const otra = yield* comparar(caso, {
        _tag: "Comunidad",
        residencia: "catalunya",
      }).pipe(Effect.provide(CatalogoNormativo.layer))
      if (otra._tag !== "Comparada") throw new Error(otra._tag)
      expect(otra.porFila.get(NODO_DEDUCCION_TRABAJO)?.centimos).toBe(25_520n)
      const de2019 = yield* comparar(caso, {
        _tag: "Ejercicio",
        anio: 2019,
      }).pipe(Effect.provide(CatalogoNormativo.layer))
      if (de2019._tag !== "Comparada") throw new Error(de2019._tag)
      expect(de2019.porFila.has(NODO_DEDUCCION_TRABAJO)).toBe(false)
    })
  )

  it.effect(
    "la fórmula enseña los cinco datos que recibió el motor, cada uno en su fila o nodo",
    () =>
      Effect.gen(function* () {
        const l = yield* liquidar(
          conAlquiler(sueldo(1_700_000n), 600_000n, 200_000n)
        )
        const d = l.deduccionTrabajo!
        const filas = filasDeLaHoja(l.grafo, l.casoEfectivo)
        const f = formulaDeNodo(
          l.grafo.porId[NODO_DEDUCCION_TRABAJO]!,
          indices(l.grafo, filas, d)
        )
        if (f.cuerpo._tag !== "Funcion") throw new Error(f.cuerpo._tag)
        const valores = f.cuerpo.argumentos.map((a) =>
          a._tag === "Fila"
            ? a.fila.centimos
            : a._tag === "Nodo"
              ? a.nodo.cifra.centimos
              : a._tag === "Dato"
                ? a.centimos
                : null
        )
        const e = d.entrada
        const c = centimosDeDecimal
        expect(valores).toEqual([
          c(e.rendimientosIntegrosTrabajoRelacionLaboral),
          c(e.rentasDistintasNoExentas),
          c(e.rendimientosNetosTrabajoComputados),
          c(e.baseLiquidableGeneral),
          l.grafo.porId["cuota_general.estatal"]!.cifra.centimos,
          l.grafo.porId["cuota_general.autonomica"]!.cifra.centimos,
        ])
        expect(valores[4]! + valores[5]!).toBe(c(e.cuotaIntegraGeneral))
        // 6.000 − 2.000 € de alquiler, sin reducciones.
        expect(valores[1]).toBe(400_000n)
        expect(filasDeFormula(f).map((fila) => fila.simbolo)).toEqual([
          "SALARIO",
          "RENDIMIENTO_TRABAJO",
          "BASE_LIQUIDABLE",
        ])
      })
  )
})

describe("deducción por obtención de rendimientos del trabajo (art. 80 bis, 2012-2014)", () => {
  // Art. 80 bis LIRPF (Ley 26/2009): 400 € con base imponible hasta 8.000 €,
  // 400 − 0,1 × (base − 8.000) hasta 12.000 € y nada desde ahí, con el límite
  // de los tipos medios aplicados al trabajo. Castilla y León 2013.
  const NODO = "cierre.deduccion_rendimientos_trabajo_actividades_art_80_bis"
  const casos: ReadonlyArray<readonly [bigint, bigint | null, bigint]> = [
    [1_200_000n, 40_000n, 27_502n], // base 7.878,30
    [1_450_000n, 10_728n, 132_234n], // 400 − 0,1 × 2.927,25 = 107,275
    [1_800_000n, null, 224_087n], // base de más de 12.000
  ]
  for (const [salario, esperada, resultante] of casos)
    it.effect(`${salario / 100n} € → ${esperada ?? "sin"} deducción`, () =>
      Effect.gen(function* () {
        const l = yield* liquidar(
          conResidencia(sueldo(salario, 2013), "castilla-y-leon")
        )
        const fila = filasDeLaHoja(l.grafo, l.casoEfectivo).find(
          (f) => f.clave === NODO
        )
        expect([fila?.centimos ?? null, l.resultante]).toEqual([
          esperada,
          resultante,
        ])
      })
    )
})
