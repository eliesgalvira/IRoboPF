// Cada prueba es un punto de entrada de Effect: provee ella misma la capa del catálogo.
// @effect-diagnostics effect/strictEffectProvide:off
/**
 * Paridad de las gráficas con el motor: la curva del perfil sale del
 * servicio de progresividad, el punto del caso de la liquidación del modelo
 * 100, y las dos tienen que contar lo mismo para un caso que es el perfil.
 */
import { describe, expect, it, layer } from "@effect/vitest"
import { Effect } from "effect"

import { CatalogoNormativo } from "@/lib/catalogo/catalogo-normativo"
import type { Residencia } from "@/lib/catalogo/esquema"
import type { AnioFiscal } from "@/lib/dominio/normativa/anio-fiscal"

import {
  type Caso,
  conEjercicio,
  conResidencia,
  conSalario,
  cotizacionDe,
  salarioDe,
} from "./caso"
import { casoInicial } from "./casos"
import { costeDelCaso } from "./coste"
import {
  ANIO_COMPARADO,
  type Curva,
  TOLERANCIA_REDONDEO,
  caeEnLaCurva,
  calcularCurva,
  perfilEn,
  tipoEfectivo,
} from "./curva"
import { derivadas } from "./derivadas"
import { formatearPorcentaje } from "./dinero"
import { tramosDeNodo } from "./escala"
import { FILA_CIERRE } from "./hoja"
import { liquidarCaso, liquidarSinMarginal } from "./motor"

const EJERCICIO = 2025 as AnioFiscal

const curva = Effect.fn("prueba.curva")(function* (
  residencia: Residencia,
  minimo: bigint,
  maximo: bigint,
  paso: bigint,
  ejercicio: AnioFiscal = EJERCICIO
) {
  const estado = yield* calcularCurva({
    residencia,
    ejercicio,
    comparado: ANIO_COMPARADO,
    rango: { minimo, maximo, paso },
  })
  if (estado._tag !== "Lista")
    return yield* Effect.die(new Error(estado.motivo))
  return estado.curva
})

const cuotaDe = Effect.fn("prueba.cuotaDe")(function* (caso: Caso) {
  const l = yield* liquidarSinMarginal(caso)
  if (l._tag !== "Liquidada")
    return yield* Effect.die(new Error(l.motivo.codigo))
  return l.grafo.porId[FILA_CIERRE]!.cifra.centimos
})

const punto = (c: Curva, salario: bigint) => {
  const p = c.puntos.find((q) => q.salario === salario)
  if (p === undefined) throw new Error(`sin punto en ${salario}`)
  return p
}

layer(CatalogoNormativo.layer)("curva del tipo efectivo", (it) => {
  it.effect(
    "28.000 € en Madrid: 14,57 % en 2025 y 12,83 % con la norma de 2019",
    () =>
      Effect.gen(function* () {
        const c = yield* curva("madrid", 2_800_000n, 2_800_000n, 100n)
        const p = punto(c, 2_800_000n)
        expect(p.actual.irpf).toBe(407_972n)
        expect(p.comparado?.ajustado.irpf).toBe(359_279n)
        expect(formatearPorcentaje(tipoEfectivo(p.actual))).toBe("14,57 %")
        expect(formatearPorcentaje(tipoEfectivo(p.comparado!.ajustado))).toBe(
          "12,83 %"
        )
      })
  )

  // El servicio redondea el IRPF una vez y el modelo 100 casilla a casilla:
  // la tolerancia con la que el punto del caso «cae en la curva» se mide aquí.
  // En 2025 el servicio inserta los salarios donde empieza y acaba la
  // deducción de la DA 61.ª, que la hoja pide al cierre: la paridad cubre sus
  // dos bordes. 2024 no tiene la deducción. En 2026 el servicio no modela
  // estas comunidades.
  for (const ejercicio of [2024, 2025] as ReadonlyArray<AnioFiscal>)
    for (const residencia of ["madrid", "catalunya"] as const)
      it.effect(
        `el caso de un sueldo paga lo que el perfil en todo el rango (${ejercicio}, ${residencia})`,
        () =>
          Effect.gen(function* () {
            const c = yield* curva(
              residencia,
              1_200_000n,
              15_000_000n,
              300_000n,
              ejercicio
            )
            expect(c.puntos.length).toBeGreaterThanOrEqual(47)
            const fuera: Array<string> = []
            for (const p of c.puntos) {
              const caso = conEjercicio(
                conSalario(casoInicial("sueldo"), p.salario),
                ejercicio
              )
              const cuota = yield* cuotaDe(conResidencia(caso, residencia))
              const d = cuota - p.actual.irpf
              if ((d < 0n ? -d : d) > TOLERANCIA_REDONDEO)
                fuera.push(
                  `${p.salario}: perfil ${p.actual.irpf}, caso ${cuota}`
                )
            }
            expect(fuera).toEqual([])
          }),
        30_000
      )

  // Dos reglas que la curva no aplicaba y la hoja sí:
  // - Cataluña 2020 sube el mínimo del contribuyente a 6.105 € con bases de
  //   hasta 12.450 € (art. 88.b Ley 5/2020): 555 € más al 12 % del primer
  //   tramo, los 66,60 € en los que la curva se apartaba entre 14.250 € y
  //   16.750 €.
  // - Canarias 2022 deduce 225, 175 o 125 € por el alza de precios según la
  //   renta (DL 1/2009, DA 4.ª, apartado Dieciséis), hasta 30.000 € de bases.
  for (const { residencia, ejercicio, minimo, maximo, paso, enUnPunto } of [
    {
      residencia: "catalunya",
      ejercicio: 2020,
      minimo: 1_400_000n,
      maximo: 1_750_000n,
      paso: 25_000n,
      enUnPunto: [1_500_000n, 43_462n],
    },
    {
      residencia: "canarias",
      ejercicio: 2022,
      minimo: 1_400_000n,
      maximo: 3_600_000n,
      paso: 100_000n,
      enUnPunto: [2_000_000n, 204_330n],
    },
  ] as const)
    it.effect(
      `${residencia} ${ejercicio}: la curva y la hoja aplican la misma regla`,
      () =>
        Effect.gen(function* () {
          const c = yield* curva(
            residencia,
            minimo,
            maximo,
            paso,
            ejercicio as AnioFiscal
          )
          const fuera: Array<string> = []
          for (const p of c.puntos) {
            const caso = conEjercicio(
              conSalario(casoInicial("sueldo"), p.salario),
              ejercicio as AnioFiscal
            )
            const cuota = yield* cuotaDe(conResidencia(caso, residencia))
            if (!caeEnLaCurva(cuota, p.actual))
              fuera.push(`${p.salario}: perfil ${p.actual.irpf}, caso ${cuota}`)
          }
          expect(fuera).toEqual([])
          expect(punto(c, enUnPunto[0]).actual.irpf).toBe(enUnPunto[1])
        }),
      30_000
    )

  // Murcia 2022 (artículo único del DL 4/2022): con bases superiores a
  // 60.000 € la cuota autonómica salta a 8.716,67 € más el 22,70 % del
  // exceso. La curva integraba los tipos sin el salto y se quedaba 90,83 €
  // por debajo de la hoja desde 65.154,23 € de sueldo (60.000,01 € de base).
  it.effect(
    "murcia 2022: la curva y la hoja aplican el salto de la escala por encima de 60.000 € de base",
    () =>
      Effect.gen(function* () {
        const ejercicio = 2022 as AnioFiscal
        const hoja = Effect.fn("prueba.hojaMurcia")(function* (
          salario: bigint
        ) {
          return yield* cuotaDe(
            conResidencia(
              conEjercicio(
                conSalario(casoInicial("sueldo"), salario),
                ejercicio
              ),
              "murcia"
            )
          )
        })
        const fuera: Array<string> = []
        const perfiles: Array<readonly [bigint, bigint, bigint]> = []
        for (const salario of [
          6_500_000n,
          6_515_422n,
          6_515_423n,
          6_600_000n,
          9_000_000n,
          12_000_000n,
        ]) {
          const perfil = yield* perfilEn(
            { residencia: "murcia", ejercicio, comparado: ANIO_COMPARADO },
            salario
          )
          if (perfil._tag !== "Lista")
            return yield* Effect.die(new Error(perfil.motivo))
          const p = punto(perfil.curva, salario)
          const cuota = yield* hoja(salario)
          perfiles.push([salario, cuota, p.actual.irpf])
          if (!caeEnLaCurva(cuota, p.actual))
            fuera.push(`${salario}: perfil ${p.actual.irpf}, caso ${cuota}`)
        }
        expect(fuera).toEqual([])
        // La hoja, fijada por la AEAT (IRPF 2022, 8.4.3.2): el salto de
        // 90,84 € aparece entre 65.154,22 € y 65.154,23 € de sueldo.
        expect(perfiles.map(([s, cuota]) => [s, cuota])).toEqual([
          [6_500_000n, 1_645_990n],
          [6_515_422n, 1_651_653n],
          [6_515_423n, 1_660_737n],
          [6_600_000n, 1_698_966n],
          [9_000_000n, 2_783_766n],
          [12_000_000n, 4_139_766n],
        ])
      }),
    60_000
  )

  it.effect("un sueldo de 17.000 € en Madrid cae en la curva de 2025", () =>
    Effect.gen(function* () {
      const caso = conSalario(casoInicial("sueldo"), 1_700_000n)
      const perfil = yield* perfilEn(
        {
          residencia: "madrid",
          ejercicio: EJERCICIO,
          comparado: ANIO_COMPARADO,
        },
        1_700_000n
      )
      if (perfil._tag !== "Lista")
        return yield* Effect.die(new Error(perfil.motivo))
      const p = punto(perfil.curva, 1_700_000n)
      expect(caeEnLaCurva(yield* cuotaDe(caso), p.actual)).toBe(true)
    })
  )
})

describe("coste laboral del caso", () => {
  it.effect(
    "28.000 €: las partes suman el coste y la empresa paga 8.979,60 €",
    () =>
      Effect.gen(function* () {
        const l = yield* liquidarCaso(casoInicial("sueldo")).pipe(
          Effect.provide(CatalogoNormativo.layer)
        )
        if (l._tag !== "Liquidada")
          return yield* Effect.die(new Error("no liquida"))
        const d = derivadas(l.grafo, l.casoEfectivo, l.marginal)
        const coste = costeDelCaso(
          salarioDe(l.casoEfectivo),
          EJERCICIO,
          d.neto,
          cotizacionDe(l.casoEfectivo)
        )
        if (coste._tag !== "Repartido") throw new Error(coste._tag)
        expect(coste.empresa.centimos).toBe(897_960n)
        expect(coste.coste).toBe(3_697_960n)
        expect(coste.partes.map((p) => [p.id, p.centimos])).toEqual([
          ["neto", 2_210_589n],
          ["irpf", 407_971n],
          ["trabajador", 181_440n],
          ["empresa", 897_960n],
        ])
        // La precarga del trabajador es la misma cuenta que la de la empresa.
        expect(coste.empresa.trabajadorRegimen).toBe(181_440n)
      })
  )

  it.effect(
    "cuotas sindicales: van aparte de la cotización y todo sigue sumando",
    () =>
      Effect.gen(function* () {
        const l = yield* liquidarCaso(casoInicial("sindical")).pipe(
          Effect.provide(CatalogoNormativo.layer)
        )
        if (l._tag !== "Liquidada")
          return yield* Effect.die(new Error("no liquida"))
        const d = derivadas(l.grafo, l.casoEfectivo, l.marginal)
        const coste = costeDelCaso(
          salarioDe(l.casoEfectivo),
          EJERCICIO,
          d.neto,
          cotizacionDe(l.casoEfectivo)
        )
        if (coste._tag !== "Repartido") throw new Error(coste._tag)
        expect(coste.partes.find((p) => p.id === "otros")?.centimos).toBe(
          10_000n
        )
        expect(coste.partes.reduce((s, p) => s + p.centimos, 0n)).toBe(
          coste.coste
        )
      })
  )
})

describe("mínimo personal y familiar en la escala", () => {
  it.effect(
    "28.000 € en Madrid: 5.550 € estatales y 5.956,65 € autonómicos",
    () =>
      Effect.gen(function* () {
        const l = yield* liquidarCaso(casoInicial("sueldo")).pipe(
          Effect.provide(CatalogoNormativo.layer)
        )
        if (l._tag !== "Liquidada")
          return yield* Effect.die(new Error("no liquida"))
        const estatal = tramosDeNodo(
          l.liquidacion,
          "cuota_general.escala_sobre_base_estatal"
        )
        const autonomica = tramosDeNodo(
          l.liquidacion,
          "cuota_general.escala_sobre_base_autonomica"
        )
        expect(estatal?.minimo?.base.toFixed(2)).toBe("5550.00")
        expect(autonomica?.minimo?.base.toFixed(2)).toBe("5956.65")
        // La parte rayada es la escala sobre el mínimo que resta el motor.
        const id = (n: string) =>
          l.grafo.porId[n as keyof typeof l.grafo.porId]?.cifra.centimos
        expect(estatal!.minimo!.centimos).toBe(
          id("cuota_general.escala_sobre_minimo_estatal")
        )
        expect(autonomica!.minimo!.centimos).toBe(
          id("cuota_general.escala_sobre_minimo_autonomica")
        )
        expect(estatal!.centimos - estatal!.minimo!.centimos).toBe(
          id("cuota_general.estatal")
        )
        expect(autonomica!.centimos - autonomica!.minimo!.centimos).toBe(
          id("cuota_general.autonomica")
        )
      })
  )
})
