// @effect-diagnostics effect/strictEffectProvide:off
import { Effect, Schema } from "effect"
import { assert, describe, expect, it } from "@effect/vitest"
import Decimal from "decimal.js"

import cotejo from "./fixtures/minimos-territoriales-2012-2026.json"
import { CatalogoNormativo } from "../lib/catalogo/catalogo-normativo"
import datosTarifasMinimos from "../lib/catalogo/datos/tarifas-minimos-2012-2026.json"
import {
  type Aplicacion,
  CatalogoSerializado,
  conceptosMinimo,
  type FechaCivil as FechaCatalogo,
  type ReglaMinimos,
  type Residencia,
  residencias,
} from "../lib/catalogo/esquema"
import {
  discapacidad33a64,
  discapacidad65OMas,
  sinDiscapacidad,
} from "../lib/dominio/irpf/caso-fiscal-anual"
import { calcularCuotasAhorro } from "../lib/dominio/irpf/cuotas/ahorro/cuotas-ahorro"
import { resolverNormativaAhorro } from "../lib/dominio/irpf/cuotas/ahorro/normativa-ahorro"
import {
  calcularMinimoPersonalFamiliar,
  type AscendienteMinimo,
  type DescendienteMinimo,
  type HechosMinimoPersonalFamiliar,
  type MinimoPersonalFamiliarCalculado,
  minimoPorConceptoCentimos,
} from "../lib/dominio/irpf/minimos/minimo-personal-familiar"
import {
  type BasesLiquidables,
  resolverNormativaMinimos,
} from "../lib/dominio/irpf/minimos/normativa-minimos"
import {
  DEVENGO_ORDINARIO,
  type Devengo,
} from "../lib/dominio/irpf/trabajo/traza-normativa"
import type { AnioFiscal } from "../lib/dominio/normativa/anio-fiscal"
import {
  CASOS_BANCO,
  expectReferenciaTrazable,
  expectReferenciaVigente,
  hechosMinimoDelBanco,
  residencia,
} from "./helpers/banco-trabajo-minimos"

// El catálogo se compila una vez (su identidad es un SHA-256 asíncrono) y
// cada cálculo corre síncrono sobre el servicio ya construido.
const catalogo = await Effect.runPromise(
  Effect.gen(function* () {
    return yield* CatalogoNormativo
  }).pipe(Effect.provide(CatalogoNormativo.layer))
)

const ejecutar = <A, E>(efecto: Effect.Effect<A, E, CatalogoNormativo>) =>
  Effect.runSync(
    efecto.pipe(Effect.provideService(CatalogoNormativo, catalogo))
  )

/** Error con que falla el efecto; si tiene éxito, la prueba falla. */
const fallo = <A, E>(efecto: Effect.Effect<A, E, CatalogoNormativo>) =>
  ejecutar(Effect.flip(efecto))

const fecha = (valor: string) => valor as FechaCatalogo

const descendiente = (
  edad: number,
  cambios: Partial<DescendienteMinimo> = {}
): DescendienteMinimo => ({
  edad,
  discapacidad: sinDiscapacidad,
  rentasAnualesExcluidasExentasCentimos: 0,
  presentaDeclaracionConRentasSuperioresA1800: false,
  titulares: 1,
  convive: true,
  fallecidoEnElEjercicio: false,
  adopcionOAcogimiento: null,
  fechaNacimiento: null,
  ...cambios,
})

const ascendiente = (
  edad: number,
  cambios: Partial<AscendienteMinimo> = {}
): AscendienteMinimo => ({
  edad,
  discapacidad: sinDiscapacidad,
  rentasAnualesExcluidasExentasCentimos: 0,
  presentaDeclaracionConRentasSuperioresA1800: false,
  titulares: 1,
  diasConvivencia: 366,
  fallecimiento: null,
  ...cambios,
})

type Cambios = Partial<
  Omit<HechosMinimoPersonalFamiliar, "ejercicio" | "residencia">
>

const hechos = (
  ejercicio: AnioFiscal,
  residenciaHabitual: Residencia,
  cambios: Cambios = {}
): HechosMinimoPersonalFamiliar => ({
  ejercicio,
  residencia: residenciaHabitual,
  devengo: DEVENGO_ORDINARIO,
  contribuyente: { edad: 40, discapacidad: sinDiscapacidad },
  descendientes: [],
  ascendientes: [],
  basesLiquidables: { generalCentimos: 5_000_000, ahorroCentimos: 0 },
  ...cambios,
})

const minimo = (
  ejercicio: AnioFiscal,
  residenciaHabitual: Residencia,
  cambios: Cambios = {}
) =>
  ejecutar(
    calcularMinimoPersonalFamiliar(
      hechos(ejercicio, residenciaHabitual, cambios)
    )
  )

const falloMinimo = (
  ejercicio: AnioFiscal,
  residenciaHabitual: Residencia,
  cambios: Cambios = {}
) =>
  fallo(
    calcularMinimoPersonalFamiliar(
      hechos(ejercicio, residenciaHabitual, cambios)
    )
  )

const fallecimiento = (anio: number, mes: number, dia: number): Devengo => ({
  _tag: "Fallecimiento",
  fecha: { anio, mes, dia },
})

const centimos = (calculo: MinimoPersonalFamiliarCalculado) =>
  calculo.minimoPersonalYFamiliarCentimos

const conceptosPendientes = (calculo: MinimoPersonalFamiliarCalculado) =>
  calculo.pendientes.map(({ concepto, gravamen }) => `${gravamen}: ${concepto}`)

/**
 * Cada sumando sale de una cuantía de la aplicación de C1 que rige su
 * gravamen o de una norma común citada; toda referencia es trazable y está
 * vigente en el ejercicio.
 */
const expectTrazable = (calculo: MinimoPersonalFamiliarCalculado) => {
  expect(calculo.normativa.catalogo).toBe(catalogo.identidad)
  for (const gravamen of [calculo.estatal, calculo.autonomico]) {
    expect(gravamen.cuantias).toBe(calculo.normativa[gravamen.gravamen])
    expect(gravamen.cuantias.procedencia.length).toBeGreaterThan(0)
    for (const sumando of gravamen.sumandos) {
      expect(
        sumando.cuantias.length + sumando.referencias.length
      ).toBeGreaterThan(0)
      for (const cuantia of sumando.cuantias) {
        expect(cuantia.aplicacion).toBe(gravamen.cuantias.aplicacion)
      }
    }
    const referencias = [
      ...gravamen.sumandos.flatMap((s) => s.referencias),
      ...gravamen.total.referencias,
      ...gravamen.reparto.general.referencias,
      ...gravamen.reparto.ahorro.referencias,
      ...gravamen.reparto.sinAplicar.referencias,
    ]
    for (const referencia of referencias) {
      expectReferenciaTrazable(referencia)
      expectReferenciaVigente(referencia, calculo.hechos.ejercicio)
    }
  }
  for (const exclusion of calculo.exclusiones) {
    for (const referencia of exclusion.referencias) {
      expectReferenciaTrazable(referencia)
    }
  }
  const pendientesEnTraza = [calculo.estatal, calculo.autonomico].flatMap((g) =>
    g.sumandos
      .flatMap((s) => s.referencias)
      .filter((r) => r.verificacion.estado === "pendiente_verificacion")
  )
  if (pendientesEnTraza.length > 0) {
    expect(calculo.pendientes.length).toBeGreaterThan(0)
  }
}

describe("mínimo personal y familiar: banco normativo de 150 casos", () => {
  it.each(CASOS_BANCO.map((caso) => [caso.id, caso] as const))(
    "%s: mínimos estatal y autonómico",
    (_id, caso) => {
      const calculo = ejecutar(
        calcularMinimoPersonalFamiliar(hechosMinimoDelBanco(caso))
      )

      expect(centimos(calculo)).toEqual({
        estatal: caso.esperado.minimo_estatal,
        autonomico: caso.esperado.minimo_autonomico,
      })
      expect(calculo.pendientes).toEqual([])
      expectTrazable(calculo)
    }
  )
})

// ---------------------------------------------------------------------------
// Cotejo territorial independiente del catálogo: 270 celdas de 15 vectores.

const CELDAS = cotejo.vectores.flatMap(({ vector, celdas }) =>
  celdas.map((celda) => ({ ...celda, vector }))
)
const BASES_ALTAS: BasesLiquidables = {
  generalCentimos: 5_000_000,
  ahorroCentimos: 0,
}

const normativa = (
  residenciaHabitual: Residencia,
  devengo: string,
  basesLiquidables = BASES_ALTAS
) =>
  ejecutar(
    resolverNormativaMinimos({
      residencia: residenciaHabitual,
      devengo: fecha(devengo),
      basesLiquidables,
    })
  )

/**
 * Vector de la regla en el orden del cotejo. El cotejo codifica el
 * incremento por edad de Illes Balears como 5.550 + 1.820; C1 lo desglosa en
 * un general de 6.105 € desde los 65 años y 1.265 € de adicional. El total a
 * los 65 años es el mismo.
 */
const vectorDelCotejo = (regla: ReglaMinimos) => {
  const vector = conceptosMinimo.map((concepto) =>
    Number(regla.cuantias[concepto])
  )
  if (regla.generalMayor65 !== null) {
    vector[1] = Number(regla.generalMayor65) - vector[0]! + vector[1]!
  }
  return vector
}

const fechaVariante = (condicion: string) => {
  const [dia, mes, anio] = /(\d{2})-(\d{2})-(\d{4})$/.exec(condicion)!.slice(1)
  return { anio: anio!, mes: mes!, dia: dia! }
}

describe("cuantías de C1 frente a las 270 celdas del cotejo territorial", () => {
  it("el cotejo cubre 17 territorios y el Estado de 2012 a 2026 con 15 vectores distintos", () => {
    expect(CELDAS).toHaveLength(270)
    expect(cotejo.vectores).toHaveLength(15)
    expect(cotejo.procedencia.orden).toEqual([...conceptosMinimo])
    expect(
      new Set(CELDAS.map((c) => `${c.territorio}|${c.ejercicio}`)).size
    ).toBe(270)
    expect(CELDAS.every((celda) => celda.estado === "verificado")).toBe(true)
  })

  it.each(
    CELDAS.map((celda) => [celda.territorio, celda.ejercicio, celda] as const)
  )("%s %i: vector de 19 cuantías", (nombre, ejercicio, celda) => {
    const ordinario = `${ejercicio}-12-31`
    if (nombre === "Estado") {
      for (const r of residencias) {
        expect(vectorDelCotejo(normativa(r, ordinario).estatal.regla)).toEqual(
          celda.vector
        )
      }
      return
    }
    expect(
      vectorDelCotejo(normativa(residencia(nombre), ordinario).autonomico.regla)
    ).toEqual(celda.vector)
  })

  it.each(cotejo.variantes.map((v) => [v.territorio, v.ejercicio, v] as const))(
    "%s %i: variantes por devengo o por bases",
    (nombre, ejercicio, celda) => {
      const r = residencia(nombre)
      const principal = CELDAS.find(
        (c) => c.territorio === nombre && c.ejercicio === ejercicio
      )!
      for (const variante of celda.variantes) {
        if ("vector" in variante) {
          const { anio, mes, dia } = fechaVariante(variante.condicion)
          const vispera = `${anio}-${mes}-${String(Number(dia) - 1).padStart(2, "0")}`
          expect(
            vectorDelCotejo(normativa(r, vispera).autonomico.regla)
          ).toEqual(variante.vector)
          expect(
            vectorDelCotejo(
              normativa(r, `${anio}-${mes}-${dia}`).autonomico.regla
            )
          ).toEqual(principal.vector)
          continue
        }
        // Cataluña: mínimo general de 6.105 € con bases de hasta 12.450 €. En
        // 2021, al devengo ordinario la STC 186/2021 ya lo había anulado.
        const reducido = normativa(r, `${ejercicio}-12-31`, {
          generalCentimos: 1_245_000,
          ahorroCentimos: 0,
        }).autonomico
        expect(Number(reducido.regla.cuantias["contribuyente.general"])).toBe(
          variante.aplicable ? variante.contribuyente_general : 5550
        )
      }
    }
  )
})

describe("separación del gravamen estatal y el autonómico", () => {
  it("Madrid 2013, tres hijos de 7, 9 y 11 años: 12.699 y 13.066,20", () => {
    const calculo = minimo(2013, "madrid", {
      descendientes: [descendiente(7), descendiente(9), descendiente(11)],
      basesLiquidables: { generalCentimos: 0, ahorroCentimos: 3_000_000 },
    })

    expect(centimos(calculo)).toEqual({
      estatal: 1_269_900,
      autonomico: 1_306_620,
    })
    // El mayor es el primero: 4.039,20 recae en el de 7 años.
    expect(
      calculo.autonomico.sumandos.map((s) => [s.concepto, s.exacto.toString()])
    ).toEqual([
      ["contribuyente", "5151"],
      ["descendiente 2 (1.º)", "1836"],
      ["descendiente 1 (2.º)", "2040"],
      ["descendiente 0 (3.º)", "4039.2"],
    ])
    expect(calculo.autonomico.sumandos[3]!.cuantias).toEqual([
      {
        aplicacion: calculo.normativa.autonomico.aplicacion,
        concepto: "descendientes.tercero",
      },
    ])
    expect(calculo.autonomico.reparto.general.centimos).toBe(0)
    expect(calculo.autonomico.reparto.ahorro.centimos).toBe(1_306_620)
    expectTrazable(calculo)
  })

  it("Madrid 2015, cuatro hijos y dos titulares: 13.750 y 14.175", () => {
    const calculo = minimo(2015, "madrid", {
      descendientes: [13, 9, 5, 2].map((edad) =>
        descendiente(edad, { titulares: 2 })
      ),
    })

    expect(centimos(calculo)).toEqual({
      estatal: 1_375_000,
      autonomico: 1_417_500,
    })
    expectTrazable(calculo)
  })

  it("el prorrateo deja medio céntimo y se cuantiza una sola vez, al alza", () => {
    // Madrid 2023: 5.956,65 + 2.575,85 / 2 = 7.244,575.
    const calculo = minimo(2023, "madrid", {
      descendientes: [descendiente(5, { titulares: 2 })],
    })

    expect(calculo.estatal.total.exacto.toString()).toBe("6750")
    expect(calculo.autonomico.total.exacto.toString()).toBe("7244.575")
    expect(calculo.autonomico.total.empateMedioCentimo).toBe(true)
    expect(calculo.autonomico.total.centimos).toBe(724_458)
  })

  it("tres titulares: (2.400 + 2.800) / 3 sin redondear cada sumando", () => {
    const calculo = minimo(2016, "aragon", {
      descendientes: [descendiente(1, { titulares: 3 })],
    })

    expect(calculo.estatal.total.exacto.toFixed(6)).toBe("7283.333333")
    expect(calculo.estatal.total.centimos).toBe(728_333)
    expect(calculo.estatal.total.empateMedioCentimo).toBe(false)
  })

  it("Andalucía, Comunitat Valenciana, Galicia y Canarias sustituyen las 19 cuantías", () => {
    const familia = {
      contribuyente: { edad: 76, discapacidad: discapacidad33a64() },
      descendientes: [descendiente(10), descendiente(2)],
      ascendientes: [ascendiente(80)],
    }

    expect(centimos(minimo(2024, "andalucia", familia)).autonomico).toBe(
      (5790 + 1200 + 1460 + 3130 + 2510 + 2820 + 2920 + 1200 + 1460) * 100
    )
    expect(
      centimos(minimo(2024, "comunitat-valenciana", familia)).autonomico
    ).toBe((6105 + 1265 + 1540 + 3300 + 2640 + 2970 + 3080 + 1265 + 1540) * 100)
    expect(centimos(minimo(2024, "galicia", familia)).autonomico).toBe(
      (5789 + 1199 + 1460 + 3129 + 2503 + 2816 + 2920 + 1199 + 1460) * 100
    )
    expect(centimos(minimo(2024, "canarias", familia)).autonomico).toBe(
      (5606 + 1162 + 1414 + 3030 + 2424 + 2727 + 2828 + 1162 + 1414) * 100
    )
    expect(centimos(minimo(2024, "canarias", familia)).estatal).toBe(
      (5550 + 1150 + 1400 + 3000 + 2400 + 2700 + 2800 + 1150 + 1400) * 100
    )
  })

  it("La Rioja desde 2018: solo la discapacidad de descendientes sube un 10 %", () => {
    const familia = {
      contribuyente: { edad: 40, discapacidad: discapacidad33a64() },
      descendientes: [descendiente(30, { discapacidad: discapacidad65OMas })],
    }

    expect(centimos(minimo(2018, "la-rioja", familia))).toEqual({
      estatal: (5550 + 3000 + 2400 + 9000 + 3000) * 100,
      autonomico: (5550 + 3000 + 2400 + 9900 + 3000) * 100,
    })
    expect(centimos(minimo(2017, "la-rioja", familia))).toEqual({
      estatal: 2_295_000,
      autonomico: 2_295_000,
    })
  })

  it("Castilla-La Mancha 2014: mínimo por descendientes propio solo ese año", () => {
    const hijos = { descendientes: [descendiente(4), descendiente(2)] }

    expect(centimos(minimo(2014, "castilla-la-mancha", hijos))).toEqual({
      estatal: (5151 + 1836 + 2040 + 2244) * 100,
      autonomico: Math.round((5151 + 1927.8 + 2142 + 2356.2) * 100),
    })
    expect(centimos(minimo(2015, "castilla-la-mancha", hijos)).autonomico).toBe(
      (5550 + 2400 + 2700 + 2800) * 100
    )
  })
})

describe("Illes Balears, Cantabria y Cataluña según C1", () => {
  it("Balears 2016: el general por edad de C1 da 7.370 € al mayor de 65 y 8.910 € al de 75", () => {
    const de60 = minimo(2016, "illes-balears")
    const de70 = minimo(2016, "illes-balears", {
      contribuyente: { edad: 70, discapacidad: sinDiscapacidad },
    })
    const de76 = minimo(2016, "illes-balears", {
      contribuyente: { edad: 76, discapacidad: sinDiscapacidad },
    })

    expect(centimos(de60)).toEqual({ estatal: 555_000, autonomico: 555_000 })
    expect(centimos(de70)).toEqual({ estatal: 670_000, autonomico: 737_000 })
    expect(centimos(de76)).toEqual({ estatal: 810_000, autonomico: 891_000 })
    expect(
      de70.autonomico.sumandos.map((s) => [
        s.exacto.toString(),
        s.cuantias.map((c) => c.concepto),
      ])
    ).toEqual([
      ["6105", ["generalMayor65"]],
      ["1265", ["contribuyente.adicional_mayor65"]],
    ])
    expect(de76.pendientes).toEqual([])
    expectTrazable(de76)
  })

  it("Balears 2023: un fallecimiento el 25-11 aplica la redacción de la Ley 13/2014", () => {
    const hijos = { descendientes: [descendiente(10), descendiente(8)] }
    const antes = minimo(2023, "illes-balears", {
      ...hijos,
      devengo: fallecimiento(2023, 11, 25),
    })
    const despues = minimo(2023, "illes-balears", {
      ...hijos,
      devengo: fallecimiento(2023, 11, 26),
    })

    expect(centimos(antes).autonomico).toBe((5550 + 2400 + 2700) * 100)
    expect(centimos(despues).autonomico).toBe((5550 + 2400 + 2970) * 100)
    expect(antes.normativa.autonomico.aplicacion).not.toBe(
      despues.normativa.autonomico.aplicacion
    )
    expectTrazable(antes)
  })

  it("Cantabria 2014: 7.200 € y 2.400 € de asistencia desde el 65 %", () => {
    const calculo = minimo(2014, "cantabria", {
      contribuyente: { edad: 40, discapacidad: discapacidad65OMas },
    })

    expect(centimos(calculo)).toEqual({
      estatal: (5151 + 7038 + 2316) * 100,
      autonomico: (5151 + 7200 + 2400) * 100,
    })
    expect(calculo.pendientes).toEqual([])
  })

  it("Cataluña 2020: 6.105 € si las bases liquidables suman hasta 12.450 €", () => {
    const enUmbral = minimo(2020, "catalunya", {
      basesLiquidables: { generalCentimos: 1_200_000, ahorroCentimos: 45_000 },
    })
    const sobreUmbral = minimo(2020, "catalunya", {
      basesLiquidables: { generalCentimos: 1_200_000, ahorroCentimos: 45_001 },
    })

    expect(centimos(enUmbral)).toEqual({
      estatal: 555_000,
      autonomico: 610_500,
    })
    expect(enUmbral.normativa.autonomico.condicion).toEqual({
      magnitud: "suma-bases-liquidables-general-y-ahorro",
      limite: "12450",
      valorCentimos: 1_245_000,
      rama: "hasta",
    })
    expect(centimos(sobreUmbral).autonomico).toBe(555_000)
    expect(sobreUmbral.normativa.autonomico.condicion?.rama).toBe("superiorA")
    expectTrazable(enUmbral)
  })

  // P1.5 + P11: STC 186/2021 (BOE 25-11-2021), FJ 3 D conserva las obligaciones
  // devengadas antes de su publicación.
  it("Cataluña 2021: 6.105 € antes del 25-11 con bases ≤ 12.450 € (FJ 3 D) y 5.550 € desde el 25-11", () => {
    const bases = {
      basesLiquidables: { generalCentimos: 1_200_000, ahorroCentimos: 0 },
    }
    const anterior = minimo(2021, "catalunya", {
      ...bases,
      devengo: fallecimiento(2021, 11, 24),
    })
    expect(centimos(anterior)).toEqual({
      estatal: 555_000,
      autonomico: 610_500,
    })
    expect(anterior.normativa.autonomico.condicion?.rama).toBe("hasta")
    for (const devengo of [
      fallecimiento(2021, 11, 25),
      fallecimiento(2021, 11, 26),
      DEVENGO_ORDINARIO,
    ]) {
      const calculo = minimo(2021, "catalunya", { ...bases, devengo })
      expect(centimos(calculo)).toEqual({
        estatal: 555_000,
        autonomico: 555_000,
      })
      expect(calculo.normativa.autonomico.condicion).toBeNull()
    }
    // Con bases superiores al umbral, 5.550 € incluso antes del 25-11.
    const sobreUmbral = minimo(2021, "catalunya", {
      basesLiquidables: { generalCentimos: 1_245_001, ahorroCentimos: 0 },
      devengo: fallecimiento(2021, 11, 24),
    })
    expect(centimos(sobreUmbral).autonomico).toBe(555_000)
    expect(sobreUmbral.normativa.autonomico.condicion?.rama).toBe("superiorA")
  })

  it("Comunitat Valenciana 2022 y Asturias 2025: un devengo anterior a la ley usa el mínimo estatal", () => {
    expect(
      centimos(
        minimo(2022, "comunitat-valenciana", {
          devengo: fallecimiento(2022, 10, 27),
        })
      ).autonomico
    ).toBe(555_000)
    expect(
      centimos(
        minimo(2022, "comunitat-valenciana", {
          devengo: fallecimiento(2022, 10, 28),
        })
      ).autonomico
    ).toBe(610_500)
    expect(
      centimos(
        minimo(2025, "asturias", { devengo: fallecimiento(2025, 12, 2) })
      ).autonomico
    ).toBe(555_000)
    expect(centimos(minimo(2025, "asturias")).autonomico).toBe(610_500)
  })
})

describe("descendientes (art. 58 y art. 61)", () => {
  it("cuatro hijos de 13, 9, 5 y 2 años en 2015: 2.400 + 2.700 + 4.000 + 4.500 + 2.800", () => {
    const calculo = minimo(2015, "murcia", {
      descendientes: [13, 9, 5, 2].map((edad) => descendiente(edad)),
    })

    expect(centimos(calculo).estatal).toBe(2_195_000)
    expect(
      centimos(
        minimo(2015, "murcia", {
          descendientes: [13, 9, 5, 2, 1].map((edad) => descendiente(edad)),
        })
      ).estatal
    ).toBe(2_195_000 + 450_000 + 280_000)
  })

  it("excluye al de 25 años sin discapacidad e incluye al de 30 con ella", () => {
    const calculo = minimo(2019, "aragon", {
      descendientes: [
        descendiente(25),
        descendiente(30, { discapacidad: discapacidad33a64() }),
      ],
    })

    expect(centimos(calculo).estatal).toBe((5550 + 2400 + 3000) * 100)
    expect(
      calculo.exclusiones.map(({ indice, motivo }) => [indice, motivo])
    ).toEqual([
      [
        0,
        "25 años y sin discapacidad: el art. 58.1 exige menos de 25 años o discapacidad",
      ],
    ])
    expectTrazable(calculo)
  })

  it("rentas de 8.000 € no excluyen; 8.000,01 sí; la declaración con más de 1.800 € también", () => {
    const calculo = minimo(2020, "extremadura", {
      descendientes: [
        descendiente(20, { rentasAnualesExcluidasExentasCentimos: 800_000 }),
        descendiente(18, { rentasAnualesExcluidasExentasCentimos: 800_001 }),
        descendiente(16, { presentaDeclaracionConRentasSuperioresA1800: true }),
        descendiente(14, { convive: false }),
      ],
    })

    expect(centimos(calculo).estatal).toBe((5550 + 2400) * 100)
    expect(calculo.exclusiones.map(({ indice }) => indice)).toEqual([1, 2, 3])
    expect(calculo.exclusiones[1]!.referencias.map((r) => r.cita)).toEqual([
      "Ley 35/2006, art. 61, norma 2.ª",
    ])
  })

  it("adopción: + 2.800 € el año de la inscripción y los dos siguientes, sea cual sea la edad", () => {
    const adoptado = (ejercicioInscripcion: number) =>
      centimos(
        minimo(2020, "galicia", {
          descendientes: [
            descendiente(5, { adopcionOAcogimiento: { ejercicioInscripcion } }),
          ],
        })
      ).estatal

    expect(adoptado(2020)).toBe((5550 + 2400 + 2800) * 100)
    expect(adoptado(2018)).toBe((5550 + 2400 + 2800) * 100)
    expect(adoptado(2017)).toBe((5550 + 2400) * 100)
  })

  // P1.3: art. 58.2 y 61.4.ª; AEAT, Manual de Renta 2014, p. 431.
  it("2012: el vivo de 2 años y el fallecido de 1 suman cada uno 2.244 € por menor de 3", () => {
    const calculo = minimo(2012, "aragon", {
      descendientes: [
        descendiente(2),
        descendiente(1, { fallecidoEnElEjercicio: true }),
      ],
    })

    expect(centimos(calculo).estatal).toBe(
      (5151 + 1836 + 2244 + 1836 + 2244) * 100
    )
  })

  // P1.3: AEAT, manual práctico de Renta 2024, cap. 14, mínimo por
  // descendientes, apartado B.
  it("2025, hijo de un año fallecido: 5.550 + 2.400 + 2.800 = 10.750 € en ambos gravámenes", () => {
    const calculo = minimo(2025, "castilla-la-mancha", {
      descendientes: [descendiente(1, { fallecidoEnElEjercicio: true })],
    })

    expect(centimos(calculo)).toEqual({
      estatal: 1_075_000,
      autonomico: 1_075_000,
    })
    expect(
      calculo.estatal.sumandos.map((s) => [s.concepto, s.exacto.toString()])
    ).toEqual([
      ["contribuyente", "5550"],
      ["descendiente 0 fallecido", "2400"],
      ["descendiente 0 menor de 3 años", "2800"],
    ])
    expect(calculo.pendientes).toEqual([])
    expectTrazable(calculo)
  })

  it("el incremento del fallecido menor de 3 años se prorratea entre sus titulares", () => {
    const calculo = minimo(2025, "murcia", {
      descendientes: [
        descendiente(2, { fallecidoEnElEjercicio: true, titulares: 2 }),
      ],
    })

    expect(centimos(calculo).estatal).toBe((5550 + 1200 + 1400) * 100)
  })

  it("fallecido más joven que el vivo: 2.400 fijos sin tocar el orden del vivo", () => {
    const calculo = minimo(2025, "castilla-la-mancha", {
      descendientes: [
        descendiente(12),
        descendiente(8, { fallecidoEnElEjercicio: true }),
      ],
    })

    expect(centimos(calculo).estatal).toBe(1_035_000)
    expect(calculo.pendientes).toEqual([])
  })

  // P1.4: AEAT, manual práctico de Renta 2024, cap. 14, apartado A: los
  // fallecidos antes del devengo no cuentan en el orden.
  it("fallecido mayor que el vivo: el vivo es el primero y el fallecido aporta su fijo (10.350 €)", () => {
    const calculo = minimo(2025, "castilla-la-mancha", {
      descendientes: [
        descendiente(5),
        descendiente(10, { fallecidoEnElEjercicio: true }),
      ],
    })

    expect(centimos(calculo)).toEqual({
      estatal: 1_035_000,
      autonomico: 1_035_000,
    })
    expect(calculo.estatal.sumandos.map((s) => s.concepto)).toEqual([
      "contribuyente",
      "descendiente 0 (1.º)",
      "descendiente 1 fallecido",
    ])
    expect(calculo.pendientes).toEqual([])
    expectTrazable(calculo)
  })

  it("el fallecido no adelanta a los vivos que vienen detrás: tercero vivo con un fallecido mayor", () => {
    const calculo = minimo(2019, "murcia", {
      descendientes: [
        descendiente(20, { fallecidoEnElEjercicio: true }),
        descendiente(15),
        descendiente(10),
        descendiente(5),
      ],
    })

    expect(centimos(calculo).estatal).toBe(
      (5550 + 2400 + 2700 + 4000 + 2400) * 100
    )
  })

  it("titulares distintos por hijo: prorrateo individual en el orden por edad", () => {
    const calculo = minimo(2019, "murcia", {
      descendientes: [
        descendiente(10, { titulares: 1 }),
        descendiente(5, { titulares: 2 }),
      ],
    })

    expect(centimos(calculo).estatal).toBe((5550 + 2400 + 1350) * 100)
    expect(calculo.pendientes).toEqual([])
  })

  describe("empates de edad (P1.4)", () => {
    // Dos hijos de 7 años en 2025, uno compartido y otro con un titular.
    const compartido = (
      fechaNacimiento: DescendienteMinimo["fechaNacimiento"]
    ) => descendiente(7, { titulares: 2, fechaNacimiento })
    const propio = (fechaNacimiento: DescendienteMinimo["fechaNacimiento"]) =>
      descendiente(7, { titulares: 1, fechaNacimiento })
    const marzo = { anio: 2018, mes: 3, dia: 1 }
    const septiembre = { anio: 2018, mes: 9, dia: 1 }

    it("sin fecha de nacimiento, el orden cambia el importe y no se liquida, entre en el orden que entre", () => {
      for (const descendientes of [
        [compartido(null), propio(null)],
        [propio(null), compartido(null)],
      ]) {
        const error = falloMinimo(2025, "murcia", { descendientes })
        assert(error._tag === "OrdenDescendientesNoDeterminado")
        expect(error.edad).toBe(7)
        expect([...error.descendientes].toSorted()).toEqual([0, 1])
      }
    })

    it("con fecha de nacimiento, el mayor es el primero y el resultado no depende del orden de entrada", () => {
      const resultados = [
        [compartido(marzo), propio(septiembre)],
        [propio(septiembre), compartido(marzo)],
      ].map((descendientes) =>
        centimos(minimo(2025, "murcia", { descendientes }))
      )
      // 5.550 + 2.400 / 2 + 2.700.
      expect(resultados).toEqual([
        { estatal: 945_000, autonomico: 945_000 },
        { estatal: 945_000, autonomico: 945_000 },
      ])

      const alReves = [
        [compartido(septiembre), propio(marzo)],
        [propio(marzo), compartido(septiembre)],
      ].map(
        (descendientes) =>
          centimos(minimo(2025, "murcia", { descendientes })).estatal
      )
      // 5.550 + 2.400 + 2.700 / 2.
      expect(alReves).toEqual([930_000, 930_000])
    })

    it("un empate que no cambia el importe se liquida sin fecha", () => {
      // Mismos titulares: cualquier orden suma lo mismo.
      expect(
        centimos(
          minimo(2025, "murcia", {
            descendientes: [descendiente(7), descendiente(7)],
          })
        ).estatal
      ).toBe((5550 + 2400 + 2700) * 100)
      // Cuarto y quinto puestos: la misma cuantía en cualquier orden.
      expect(
        centimos(
          minimo(2025, "murcia", {
            descendientes: [
              descendiente(15),
              descendiente(12),
              descendiente(10),
              descendiente(7, { titulares: 2 }),
              descendiente(7),
            ],
          })
        ).estatal
      ).toBe((5550 + 2400 + 2700 + 4000 + 2250 + 4500) * 100)
    })

    it("gemelos con titulares distintos nacidos el mismo día no se liquidan", () => {
      const error = falloMinimo(2025, "murcia", {
        descendientes: [compartido(marzo), propio(marzo)],
      })
      assert(error._tag === "OrdenDescendientesNoDeterminado")
    })
  })

  it("Andalucía 2023, hijo fallecido: la 61.4.ª estatal en el autonómico queda pendiente", () => {
    const calculo = minimo(2023, "andalucia", {
      descendientes: [descendiente(6, { fallecidoEnElEjercicio: true })],
    })

    expect(centimos(calculo)).toEqual({
      estatal: (5550 + 2400) * 100,
      autonomico: (5790 + 2400) * 100,
    })
    expect(conceptosPendientes(calculo)).toEqual([
      "autonomico: descendiente 0 fallecido",
    ])
    expectTrazable(calculo)
  })

  it("casillas 0513 y 0514: art. 58, incremento del 58.2 y fallecido, sin el art. 60, cuantizadas una vez", () => {
    const casillas = (
      territorio: Residencia,
      descendientes: ReadonlyArray<DescendienteMinimo>
    ) => {
      const calculo = minimo(2025, territorio, { descendientes })
      return [
        minimoPorConceptoCentimos(calculo.estatal, "descendiente"),
        minimoPorConceptoCentimos(calculo.autonomico, "descendiente"),
      ]
    }
    const clm = "castilla-la-mancha"
    // 2.400 + 2.700 + 4.000 + 4.500.
    expect(
      casillas(
        clm,
        [12, 10, 8, 5].map((edad) => descendiente(edad))
      )
    ).toEqual([1_360_000, 1_360_000])
    // El fallecido aporta 2.400 € sin ocupar puesto: el vivo sigue siendo el primero.
    expect(
      casillas(clm, [
        descendiente(10, { fallecidoEnElEjercicio: true }),
        descendiente(8),
      ])
    ).toEqual([480_000, 480_000])
    // Adopción inscrita en 2023: + 2.800 € con 9 años; inscrita en 2022, ya no.
    expect(
      casillas(clm, [
        descendiente(9, {
          adopcionOAcogimiento: { ejercicioInscripcion: 2023 },
        }),
      ])
    ).toEqual([520_000, 520_000])
    expect(
      casillas(clm, [
        descendiente(9, {
          adopcionOAcogimiento: { ejercicioInscripcion: 2022 },
        }),
      ])
    ).toEqual([240_000, 240_000])
    // La discapacidad del descendiente va al art. 60 (casillas 0517 y 0518).
    expect(
      casillas(clm, [descendiente(30, { discapacidad: discapacidad33a64() })])
    ).toEqual([240_000, 240_000])
    // (2.400 + 2.700 + 4.000 + 2.800) / 3 = 3.966,666…: 3.966,67 con una sola cuantización.
    expect(
      casillas(
        clm,
        [12, 10, 1].map((edad) => descendiente(edad, { titulares: 3 }))
      )
    ).toEqual([396_667, 396_667])
    // Renta WEB Open 2025, Madrid, un hijo de 10 años y dos titulares: 0513 = 1.200,00 y
    // 0514 = 2.575,85 / 2 = 1.287,93.
    expect(casillas("madrid", [descendiente(10, { titulares: 2 })])).toEqual([
      120_000, 128_793,
    ])
  })
})

describe("ascendientes (art. 59 y art. 61)", () => {
  it("convivencia: 183 de 365 días basta; 182 no", () => {
    const con = (diasConvivencia: number) =>
      minimo(2019, "murcia", {
        ascendientes: [ascendiente(70, { diasConvivencia })],
      })

    expect(centimos(con(183)).estatal).toBe((5550 + 1150) * 100)
    expect(centimos(con(182)).estatal).toBe(555_000)
    expect(con(182).exclusiones[0]!.motivo).toBe(
      "convivió 182 de 365 días, menos de la mitad"
    )
  })

  it("mayor de 75 con discapacidad del 65 %: 1.150 + 1.400 + 9.000 + 3.000", () => {
    const calculo = minimo(2015, "murcia", {
      ascendientes: [ascendiente(76, { discapacidad: discapacidad65OMas })],
    })

    expect(centimos(calculo).estatal).toBe(2_010_000)
  })

  it("menor de 65: solo con discapacidad; rentas y declaración excluyen", () => {
    const calculo = minimo(2021, "ceuta", {
      ascendientes: [
        ascendiente(60, { discapacidad: discapacidad33a64() }),
        ascendiente(64),
        ascendiente(70, { rentasAnualesExcluidasExentasCentimos: 800_001 }),
        ascendiente(70, { presentaDeclaracionConRentasSuperioresA1800: true }),
        ascendiente(70, { titulares: 2 }),
      ],
    })

    expect(centimos(calculo).estatal).toBe((5550 + 1150 + 3000 + 575) * 100)
    expect(calculo.exclusiones.map(({ indice }) => indice)).toEqual([1, 2, 3])
  })

  it("desde 2015, el ascendiente fallecido cuenta 1.150 € si convivió la mitad hasta su muerte", () => {
    // 2020 es bisiesto: del 1-1 al 30-6 van 182 días.
    const con = (diasConvivencia: number) =>
      minimo(2020, "murcia", {
        ascendientes: [
          ascendiente(80, {
            diasConvivencia,
            fallecimiento: { anio: 2020, mes: 6, dia: 30 },
          }),
        ],
      })

    expect(centimos(con(91)).estatal).toBe((5550 + 1150) * 100)
    expect(centimos(con(90)).estatal).toBe(555_000)
  })

  it("en 2014 el ascendiente fallecido no genera mínimo (61.3.ª y 61.4.ª)", () => {
    const calculo = minimo(2014, "murcia", {
      ascendientes: [
        ascendiente(80, { fallecimiento: { anio: 2014, mes: 6, dia: 30 } }),
      ],
    })

    expect(centimos(calculo).estatal).toBe(515_100)
    expect(calculo.exclusiones[0]!.referencias.map((r) => r.cita)).toEqual([
      "Ley 35/2006, art. 61, norma 3.ª",
      "Ley 35/2006, art. 61, norma 4.ª",
    ])
  })

  it("la discapacidad del ascendiente fallecido se suma y queda pendiente de doctrina", () => {
    const calculo = minimo(2020, "murcia", {
      ascendientes: [
        ascendiente(80, {
          discapacidad: discapacidad33a64(),
          fallecimiento: { anio: 2020, mes: 9, dia: 1 },
          diasConvivencia: 245,
        }),
      ],
    })

    expect(centimos(calculo).estatal).toBe((5550 + 1150 + 3000) * 100)
    expect(conceptosPendientes(calculo)).toEqual([
      "estatal: discapacidad del ascendiente 0 fallecido",
      "autonomico: discapacidad del ascendiente 0 fallecido",
    ])
    expectTrazable(calculo)
  })

  it("si fallece el contribuyente, la mitad se mide sobre su período impositivo", () => {
    const calculo = minimo(2019, "murcia", {
      devengo: fallecimiento(2019, 6, 30),
      ascendientes: [ascendiente(70, { diasConvivencia: 91 })],
    })

    expect(centimos(calculo).estatal).toBe((5550 + 1150) * 100)
  })
})

describe("reparto del art. 56.2 entre la base general y la del ahorro", () => {
  it("Andalucía 2012 (N028): 300 € a la base general y 4.851 € a la del ahorro", () => {
    const calculo = minimo(2012, "andalucia", {
      basesLiquidables: { generalCentimos: 30_000, ahorroCentimos: 650_000 },
    })

    for (const gravamen of [calculo.estatal, calculo.autonomico]) {
      expect(gravamen.reparto.general.centimos).toBe(30_000)
      expect(gravamen.reparto.ahorro.centimos).toBe(485_100)
      expect(gravamen.reparto.sinAplicar.centimos).toBe(0)
    }
  })

  it("estatal y autonómico consumen su remanente por separado (Madrid 2023)", () => {
    const calculo = minimo(2023, "madrid", {
      basesLiquidables: { generalCentimos: 400_000, ahorroCentimos: 1_000_000 },
    })

    expect(calculo.estatal.reparto.ahorro.centimos).toBe(155_000)
    expect(calculo.autonomico.reparto.ahorro.centimos).toBe(195_665)
  })

  it("el mínimo que excede ambas bases queda sin aplicar; una base general negativa cuenta como 0", () => {
    const sobrante = minimo(2016, "aragon", {
      basesLiquidables: { generalCentimos: 100_000, ahorroCentimos: 200_000 },
    })
    const negativa = minimo(2016, "aragon", {
      basesLiquidables: { generalCentimos: -50_000, ahorroCentimos: 1_000_000 },
    })

    expect(sobrante.estatal.reparto.sinAplicar.centimos).toBe(255_000)
    expect(negativa.estatal.reparto.general.centimos).toBe(0)
    expect(negativa.estatal.reparto.ahorro.centimos).toBe(555_000)
  })

  it("calcularCuotasAhorro (F2) recibe los totales y repite el mismo remanente del ahorro", () => {
    const ahorro = ejecutar(
      resolverNormativaAhorro({
        residencia: "comunitat-valenciana",
        devengo: fecha("2024-12-31"),
      })
    )
    for (const general of [-100_000, 0, 30_000, 500_000, 2_000_000]) {
      for (const baseAhorro of [0, 50_000, 485_100, 3_000_000]) {
        const calculo = minimo(2024, "comunitat-valenciana", {
          descendientes: [descendiente(1, { titulares: 2 })],
          basesLiquidables: {
            generalCentimos: general,
            ahorroCentimos: baseAhorro,
          },
        })
        const cuotas = calcularCuotasAhorro(ahorro, {
          baseLiquidableGeneralCentimos: general,
          baseLiquidableAhorroCentimos: baseAhorro,
          minimoPersonalYFamiliarCentimos:
            calculo.minimoPersonalYFamiliarCentimos,
        })
        expect(cuotas.estatal.minimoAhorro.centimos).toBe(
          calculo.estatal.reparto.ahorro.centimos
        )
        expect(cuotas.autonomico.minimoAhorro.centimos).toBe(
          calculo.autonomico.reparto.ahorro.centimos
        )
      }
    }
  })
})

describe("procedencia y fallo en cerrado sobre C1", () => {
  it("conserva la identidad del catálogo, su cierre y la procedencia BOE de cada gravamen", () => {
    const de2014 = minimo(2014, "murcia")
    const de2015 = minimo(2015, "murcia")
    const de2026 = minimo(2026, "murcia")

    expect(de2015.normativa.catalogo).toMatch(/^[0-9a-f]{64}$/)
    expect(de2015.normativa.catalogo).toBe(catalogo.identidad)
    expect(de2015.normativa.cierre).toEqual({ _tag: "Cerrado" })
    expect(de2026.normativa.cierre).toEqual({
      _tag: "ProvisionalAlCorte",
      corte: catalogo.corte,
    })
    expect(de2014.normativa.estatal.aplicacion).not.toBe(
      de2015.normativa.estatal.aplicacion
    )
    expect(de2015.normativa.estatal.procedencia).toContainEqual(
      expect.objectContaining({
        evidencia: expect.objectContaining({
          localizador: expect.objectContaining({
            norma: "BOE-A-2006-20764",
            bloque: "a57",
            fechaVigencia: "2015-01-01",
          }),
          literal: expect.stringContaining(
            "El mínimo del contribuyente será, con carácter general, de 5.550 euros anuales."
          ),
        }),
      })
    )
  })

  it("el total autonómico cita el art. 56.3 y la Ley 22/2009", () => {
    const calculo = minimo(2019, "murcia")

    expect(calculo.autonomico.total.referencias.map((r) => r.cita)).toEqual([
      "Ley 35/2006, art. 56.3 (redacción de la Ley 22/2009)",
      "Ley 22/2009, art. 46.1.a",
    ])
    expect(calculo.autonomico.sumandos[0]!.cuantias).toEqual([
      {
        aplicacion: calculo.normativa.autonomico.aplicacion,
        concepto: "contribuyente.general",
      },
    ])
  })

  it("un devengo fuera del catálogo falla con SinCobertura", () => {
    const error = falloMinimo(2027 as AnioFiscal, "murcia")
    assert(error._tag === "SinCobertura")
    expect(error.devengo).toBe("2027-12-31")
  })

  describe("con catálogos alterados", () => {
    const datos =
      Schema.decodeUnknownSync(CatalogoSerializado)(datosTarifasMinimos)
    const alterado = (
      predicado: (a: Aplicacion) => boolean,
      cambio: (a: Aplicacion) => ReadonlyArray<Aplicacion>
    ) => {
      assert(datos.aplicaciones.some(predicado))
      return {
        ...datos,
        aplicaciones: datos.aplicaciones.flatMap((a) =>
          predicado(a) ? cambio(a) : [a]
        ),
      }
    }
    const minimosDe =
      (gravamen: string, residenciaHabitual: string, anio: number) =>
      (a: Aplicacion) =>
        a.componente === "minimos" &&
        a.gravamen === gravamen &&
        a.residencias.includes(residenciaHabitual as Residencia) &&
        a.ejercicios.includes(anio)
    const conCatalogo = (entrada: unknown, residenciaHabitual: Residencia) =>
      Effect.flip(
        calcularMinimoPersonalFamiliar(hechos(2025, residenciaHabitual)).pipe(
          Effect.provide(CatalogoNormativo.layerDesde(entrada))
        )
      )

    it.effect("mínimo estatal pendiente: MinimosNoDeterminados", () =>
      Effect.gen(function* () {
        const error = yield* conCatalogo(
          alterado(minimosDe("estatal", "madrid", 2025), (a) => [
            { ...a, adjudicacion: { ...a.adjudicacion, estado: "pendiente" } },
          ]),
          "madrid"
        )
        assert(error._tag === "MinimosNoDeterminados")
        expect(error.motivo).toBe("AdjudicacionPendiente")
        expect(error.gravamen).toBe("estatal")
      })
    )

    it.effect(
      "sin aplicación autonómica: SinCobertura, nunca el mínimo estatal",
      () =>
        Effect.gen(function* () {
          const error = yield* conCatalogo(
            alterado(minimosDe("autonomico", "madrid", 2025), () => []),
            "madrid"
          )
          assert(error._tag === "SinCobertura")
          expect(error.gravamen).toBe("autonomico")
        })
    )

    it.effect("una adición de mínimos no prevista: MinimosNoDeterminados", () =>
      Effect.gen(function* () {
        const error = yield* conCatalogo(
          alterado(minimosDe("autonomico", "murcia", 2025), (a) => [
            a,
            {
              ...a,
              id: `${a.id}~adicion` as Aplicacion["id"],
              funcion: "adicion",
            },
          ]),
          "murcia"
        )
        assert(error._tag === "MinimosNoDeterminados")
        expect(error.motivo).toBe("AdicionesNoPrevistas")
      })
    )
  })

  it("los titulares deben ser un entero positivo", () => {
    expect(() =>
      minimo(2019, "murcia", {
        descendientes: [descendiente(5, { titulares: 0 })],
      })
    ).toThrow(/titulares del mínimo/)
  })

  it("la cuantía del catálogo se lee exacta: 4.039,20 € son 403.920 céntimos", () => {
    const regla = normativa("madrid", "2013-12-31").autonomico.regla
    expect(regla.cuantias["descendientes.tercero"]).toBe("4039.2")
    expect(
      new Decimal(regla.cuantias["descendientes.tercero"]).mul(100).toNumber()
    ).toBe(403_920)
  })
})
