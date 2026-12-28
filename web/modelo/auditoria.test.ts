// Cada prueba es un punto de entrada de Effect: provee ella misma la capa del catálogo.
// @effect-diagnostics effect/strictEffectProvide:off
/**
 * Auditar sobre la hoja: la auditoría que pinta la web es la misma que da
 * `auditar` del motor sobre el mismo caso, y el signo de «A devolver» se lee
 * desde el ciudadano, con la misma regla que Comparar.
 */
import { describe, expect, it } from "@effect/vitest"
import { Effect, Exit } from "effect"

import { CatalogoNormativo } from "@/lib/catalogo/catalogo-normativo"
import { crearMotorIrpf } from "@/lib/dominio/irpf"

import {
  type Auditoria,
  auditarLiquidacion,
  declaracionDeEjemplo,
} from "./auditoria"
import { type Caso, conHechos } from "./caso"
import { casoInicial } from "./casos"
import { celdaAuditada } from "./comparar"
import { formatearEuros } from "./dinero"
import { FILA_CIERRE, FILA_RESULTADO, type Fila, filasDeLaHoja } from "./hoja"
import { liquidarCaso } from "./motor"

const liquidar = Effect.fn("prueba.liquidar")(function* (caso: Caso) {
  const l = yield* liquidarCaso(caso)
  if (l._tag !== "Liquidada")
    return yield* Effect.die(new Error(l.motivo.codigo))
  return l
})

/** Las casillas de un caso liquidado, como las presentaría una gestoría. */
const declaracionDe = Effect.fn("prueba.declaracionDe")(function* (
  caso: Caso,
  origen: string
) {
  const l = yield* liquidar(caso)
  const casillas: Record<string, { euros: string }> = {}
  for (const nodo of l.grafo.nodos)
    if (nodo.casillaModelo100 !== null)
      casillas[nodo.casillaModelo100] = { euros: nodo.cifra.euros }
  return { origen, ejercicio: l.grafo.ejercicio, casillas }
})

const auditada = (a: Auditoria) => {
  if (a._tag !== "Auditada") throw new Error(JSON.stringify(a.motivo))
  return a
}

/** La fila 0670 de la hoja y su celda frente a la declaración. */
const resultado = (
  l: Effect.Success<ReturnType<typeof liquidar>>,
  a: Extract<Auditoria, { _tag: "Auditada" }>
) => {
  const fila = filasDeLaHoja(l.grafo, l.casoEfectivo).find(
    (f) => f.clave === FILA_RESULTADO
  )!
  const externo = a.porNodo.get(FILA_RESULTADO as never)!.externo
  return celdaAuditada(fila, externo)
}

describe("auditar sobre la hoja", () => {
  it.effect(
    "la gestoría de ejemplo no aplica el plan: una raíz en la 0500, la cita sellada y −417,00 € en A devolver",
    () =>
      Effect.gen(function* () {
        const l = yield* liquidar(casoInicial("plan"))
        const declaracion = yield* declaracionDeEjemplo()
        const a = auditada(
          auditarLiquidacion(l.liquidacion, l.grafo, declaracion)
        )
        expect(a.resultado.resumen).toMatchObject({
          veredicto: "con_divergencias",
          nodosContrastados: 44,
          coincidencias: 28,
          divergenciasRaiz: 1,
          divergenciasDerivadas: 15,
        })
        const [raiz] = a.resultado.divergenciasRaiz
        expect(raiz!.nodo.casillaModelo100).toBe("0500")
        expect(raiz!.diferencia.deltaCentimos).toBe(150_000n)
        const hipotesis = raiz!.hipotesis.find(
          (h) => h.codigo === "reduccion_prevision_social"
        )
        expect(hipotesis?.procedenciaLegal[0].idPasaje).toBe(
          "boe-a-2006-20764.a52.1b"
        )
        expect(a.casillas.filter((c) => c.estado === "raiz")).toHaveLength(1)

        const c = resultado(l, a)
        expect(
          [c.principal, c.referencia, c.diferencia].map((x) =>
            formatearEuros(x ?? 0n, { signo: "siempre" })
          )
        ).toEqual(["+2.213,87", "+1.796,87", "−417,00"])

        // Paridad: el mismo veredicto que `auditar` del motor, liquidando él.
        const motor = crearMotorIrpf()
        const salida = yield* Effect.promise(() =>
          motor.auditarExit({
            entrada: l.entrada,
            declaracionExterna: declaracion,
          })
        )
        yield* Effect.promise(() => motor.dispose())
        if (!Exit.isSuccess(salida)) throw new Error(String(salida))
        const ids = (r: typeof a.resultado) => ({
          resumen: {
            ...r.resumen,
            resultadoMotor: r.resumen.resultadoMotor.euros,
          },
          raices: r.divergenciasRaiz.map((d) => [
            d.nodo.id,
            d.diferencia.deltaCentimos,
          ]),
          derivadas: r.divergenciasDerivadas.map((d) => [
            d.nodo.id,
            d.diferencia.deltaCentimos,
          ]),
        })
        expect(ids(a.resultado)).toEqual(ids(salida.value))
      }).pipe(Effect.provide(CatalogoNormativo.layer))
  )

  it.effect(
    "un hijo de 2 años declarado con 4: dos raíces, mínimo estatal y autonómico",
    () =>
      Effect.gen(function* () {
        const plan = casoInicial("plan")
        const l = yield* liquidar(plan)
        const declaracion = yield* declaracionDe(
          conHechos(plan, (h) => ({
            ...h,
            descendientes: h.descendientes.map((d, i) =>
              i === 1
                ? {
                    ...d,
                    edad: 4,
                    fechaNacimiento: { anio: 2021, mes: 5, dia: 10 },
                  }
                : d
            ),
          })),
          "Gestoría"
        )
        const a = auditada(
          auditarLiquidacion(l.liquidacion, l.grafo, declaracion)
        )
        expect(
          a.resultado.divergenciasRaiz.map((d) => d.nodo.casillaModelo100)
        ).toEqual(["0519", "0520"])
        expect(resultado(l, a).diferencia).toBe(-57_005n)
      }).pipe(Effect.provide(CatalogoNormativo.layer))
  )

  it.effect("la propia liquidación coincide exacta, sin diferencia", () =>
    Effect.gen(function* () {
      const plan = casoInicial("plan")
      const l = yield* liquidar(plan)
      const a = auditada(
        auditarLiquidacion(
          l.liquidacion,
          l.grafo,
          yield* declaracionDe(plan, "Gestoría")
        )
      )
      expect(a.resultado.resumen.veredicto).toBe("coincide_exacto")
      expect(a.resultado.divergenciasRaiz).toHaveLength(0)
      expect(resultado(l, a).diferencia).toBe(0n)
    }).pipe(Effect.provide(CatalogoNormativo.layer))
  )

  it.effect(
    "una declaración de otro ejercicio se explica, no se contrasta",
    () =>
      Effect.gen(function* () {
        const l = yield* liquidar(casoInicial("plan"))
        const a = auditarLiquidacion(l.liquidacion, l.grafo, {
          ejercicio: 2024,
          casillas: { "0500": { euros: "1.00" } },
        })
        expect(a._tag).toBe("NoAuditada")
        if (a._tag === "NoAuditada")
          expect(a.motivo.campos).toContainEqual({
            clave: "motivo",
            valor: "EjercicioDistinto",
          })
      }).pipe(Effect.provide(CatalogoNormativo.layer))
  )
})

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

describe("signo de Auditar: la declaración frente a la ley, desde el ciudadano", () => {
  it("a ingresar 400,00 € según la ley y 550,00 € según la declaración: −150,00", () => {
    const c = celdaAuditada(fila(FILA_RESULTADO, 40_000n), 55_000n)
    expect([c.principal, c.referencia, c.diferencia]).toEqual([
      40_000n,
      55_000n,
      -15_000n,
    ])
  })

  it("la ley devuelve 100,00 € y la declaración sale a ingresar 50,00 €: −150,00", () => {
    const c = celdaAuditada(fila(FILA_RESULTADO, -10_000n), 5_000n)
    expect([c.principal, c.referencia, c.diferencia]).toEqual([
      10_000n,
      -5_000n,
      -15_000n,
    ])
  })

  it("el resto de filas: la declaración menos la ley", () => {
    expect(
      celdaAuditada(fila(FILA_CIERRE, 100_000n), 112_000n).diferencia
    ).toBe(12_000n)
  })
})
