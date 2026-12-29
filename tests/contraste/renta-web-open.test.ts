import { describe, expect, it } from "vitest"

import {
  CAMPOS_CONTRASTE,
  contrastarSuite,
  type CampoContraste,
  type Lecturas,
  type MotorContraste,
  type ResultadoCaso,
} from "./contrastar"
import {
  coberturaCatalogo,
  matrizTerminado,
  matrizTerminadoMarkdown,
  type CeldaTerminado,
} from "./matriz-terminado"
import type { CasoContraste, SuiteContraste } from "./modelo"
import { MOTOR_CORTE1 } from "./motor-corte1"
import { cargarSuites } from "./suites"
import { RESIDENCIAS } from "./adaptador-corte1"

const enDisco = cargarSuites()
const open = enDisco.find((s) => s.suite.nombre === "renta-web-open")!.suite
const banco = enDisco.find(
  (s) => s.suite.nombre === "banco-normativo-2026-11-29"
)!.suite
const cobertura = await coberturaCatalogo()

/** Lo que `MOTOR_TOTALES` no expone. */
const NO_EXPUESTOS: ReadonlySet<CampoContraste> = new Set([
  "minimo_estatal",
  "minimo_autonomico",
  "cuota_integra_estatal",
  "cuota_integra_autonomica",
  "cuota_liquida_estatal",
  "cuota_liquida_autonomica",
])

const sinParciales = (lecturas: Lecturas): Lecturas =>
  Object.fromEntries(
    Object.entries(lecturas).filter(
      ([campo]) => !NO_EXPUESTOS.has(campo as CampoContraste)
    )
  )

// El agregador se prueba con dos motores limitados; la matriz con
// `liquidarCorte1` completo vive en corte1-open.test.ts.
/** `liquidarCorte1` sin mínimos ni cuotas separadas por lado. */
const MOTOR_TOTALES: MotorContraste = {
  nombre: "liquidarCorte1, solo totales",
  ejecutar: (caso) => {
    const salida = MOTOR_CORTE1.ejecutar(caso)
    return salida._tag === "Liquidacion"
      ? {
          ...salida,
          lecturas: sinParciales(salida.lecturas),
          desempates: salida.desempates.map(sinParciales),
          lecturasNormativas: (salida.lecturasNormativas ?? []).map(
            sinParciales
          ),
        }
      : salida
  },
}
/** Un motor cuyo contrato no admite los hechos de ningún caso. */
const MOTOR_INEXPRESABLE: MotorContraste = {
  nombre: "inexpresable",
  ejecutar: () => ({ _tag: "Inexpresable", motivos: ["SIN_CAMPO"] }),
}

const contrastada = (
  suite: SuiteContraste,
  motor: MotorContraste = MOTOR_TOTALES
) => ({ suite, resultados: contrastarSuite(suite, motor) })

const CUOTA_GENERAL = {
  cuota_integra_estatal: "0532",
  cuota_integra_autonomica: "0533",
}

describe("suite de Renta WEB Open (verdad)", () => {
  it("se carga antes que el banco", () => {
    expect(enDisco.map((s) => s.suite.oraculo.rol)).toEqual([
      "verdad",
      "verdad",
      "regresion",
      "regresion",
    ])
    expect(open.oraculo).toMatchObject({
      tipo: "renta-web-open",
      rol: "verdad",
    })
  })

  it("solo usa casillas que Open mostró, con el número del Modelo 100 de su año o la cuota general que lo iguala", () => {
    for (const caso of open.casos) {
      const { casillas: observadas, equivalencias } = caso.trazabilidad!
      // Sin base del ahorro, la cuota general (0532, 0533) es la cuota íntegra.
      expect(Object.entries(equivalencias), caso.id).toEqual(
        Object.entries(CUOTA_GENERAL).filter(
          ([campo]) => campo in equivalencias
        )
      )
      const numeracion = {
        ...open.modelo100[String(caso.ejercicio)]!.casillas!,
        ...equivalencias,
      }
      const derivado = Object.fromEntries(
        Object.entries(numeracion).flatMap(([campo, casilla]) =>
          observadas[casilla] === undefined
            ? []
            : [[campo, observadas[casilla]]]
        )
      )
      expect(caso.esperado, caso.id).toEqual(derivado)
      expect(Object.keys(caso.esperado).length, caso.id).toBeGreaterThan(0)
    }
  })

  it("ningún caso de Open desaparece de la matriz: o la decide o queda a la vista", () => {
    const matriz = matrizTerminado({
      cobertura,
      suites: [contrastada(open, MOTOR_INEXPRESABLE), contrastada(banco)],
    })
    const mencionados = (celda: CeldaTerminado) =>
      new Set(
        [...celda.causas, ...celda.pendientesOpen, ...celda.evidencias].flatMap(
          (c) => ("caso" in c ? [c.caso] : [])
        )
      )
    for (const caso of open.casos) {
      const celdas = matriz.celdas.filter(
        (c) =>
          c.ejercicio === caso.ejercicio &&
          c.territorio === RESIDENCIAS[caso.territorio] &&
          ["trabajo", "escala-general", "minimos"].includes(c.componente)
      )
      expect(celdas, caso.id).toHaveLength(3)
      for (const celda of celdas) {
        expect(
          mencionados(celda).has(caso.id),
          `${caso.id} ${celda.componente}`
        ).toBe(true)
        // Un caso de Open sin contrastar nunca deja la celda en verde contra Open.
        expect(celda.estado).not.toBe("verde_open")
      }
    }
  })
})

/** Caso del banco que hoy deja en verde la escala general de su celda. */
const casoVerde = (): CasoContraste => {
  const matriz = matrizTerminado({ cobertura, suites: [contrastada(banco)] })
  const celda = matriz.celdas.find(
    (c) => c.estado === "verde_casilla" && c.componente === "escala-general"
  )
  expect(celda, "ninguna celda en verde contra casilla").toBeDefined()
  return banco.casos.find((c) => c.id === celda!.evidencias[0]!.caso)!
}

const suiteCon = (
  rol: "verdad" | "regresion",
  casos: ReadonlyArray<CasoContraste>
): SuiteContraste => ({
  ...(rol === "verdad" ? open : banco),
  nombre: `sintetica-${rol}`,
  modelo100: banco.modelo100,
  casos,
})

/** Mismo caso con la cuota íntegra estatal del oráculo desplazada un céntimo. */
const unCentimoMas = (caso: CasoContraste): CasoContraste => ({
  ...caso,
  esperado: {
    ...caso.esperado,
    cuota_integra_estatal: caso.esperado.cuota_integra_estatal! + 1,
  },
})

describe("jerarquía de oráculos: manda Renta WEB Open", () => {
  const caso = casoVerde()
  const celdaDe = (suites: ReadonlyArray<ReturnType<typeof contrastada>>) =>
    matrizTerminado({ cobertura, suites }).celdas.find(
      (c) =>
        c.ejercicio === caso.ejercicio &&
        c.territorio === RESIDENCIAS[caso.territorio] &&
        c.componente === "escala-general"
    )!

  it("una discrepancia contra Open no queda oculta por el banco en verde", () => {
    const celda = celdaDe([
      contrastada(suiteCon("verdad", [unCentimoMas(caso)])),
      contrastada(suiteCon("regresion", [caso])),
    ])
    expect(celda.estado).toBe("rojo")
    expect(celda.causas).toEqual([
      expect.objectContaining({
        _tag: "Discrepancia",
        rol: "verdad",
        caso: caso.id,
        campo: "cuota_integra_total",
        delta: -1,
      }),
    ])
    expect(celda.discrepanciaOraculos).toEqual({
      precedencia: "open",
      open: "discrepa",
      regresion: "coincide",
      casosOpen: [caso.id],
      casosRegresion: [caso.id],
    })
  })

  it("si Open coincide y el banco discrepa, la celda sigue a Open y lo señala", () => {
    const celda = celdaDe([
      contrastada(suiteCon("verdad", [caso])),
      contrastada(suiteCon("regresion", [unCentimoMas(caso)])),
    ])
    expect(celda.estado).toBe("verde_open")
    expect(celda.causas).toEqual([])
    expect(celda.discrepanciaOraculos).toEqual({
      precedencia: "open",
      open: "coincide",
      regresion: "discrepa",
      casosOpen: [caso.id],
      casosRegresion: [caso.id],
    })
  })

  it("si Open no puede contrastar, el verde del banco es solo contra casilla y Open queda pendiente", () => {
    const celda = celdaDe([
      contrastada(suiteCon("verdad", [caso]), MOTOR_INEXPRESABLE),
      contrastada(suiteCon("regresion", [caso])),
    ])
    expect(celda.estado).toBe("verde_casilla")
    expect(celda.pendientesOpen).toEqual([
      expect.objectContaining({
        _tag: "Inexpresable",
        caso: caso.id,
        motivos: ["SIN_CAMPO"],
      }),
    ])
  })
})

/**
 * Resultado simulado de un motor que reproduce todas las casillas que Open
 * fija para el caso: prueba el agregador, no el motor.
 */
const aciertoSimulado = (caso: CasoContraste): ResultadoCaso => {
  const e = caso.esperado
  const suma = (a?: number | null, b?: number | null) =>
    a === undefined || a === null || b === undefined || b === null
      ? undefined
      : a + b
  const importe = (campo: CampoContraste) =>
    campo === "cuota_integra_total"
      ? suma(e.cuota_integra_estatal, e.cuota_integra_autonomica)
      : campo === "cuota_liquida_total"
        ? (e.cuota_liquida_total ??
          suma(e.cuota_liquida_estatal, e.cuota_liquida_autonomica))
        : (e[campo] ?? undefined)
  return {
    id: caso.id,
    ejercicio: caso.ejercicio,
    territorio: caso.territorio,
    categoria: caso.categoria,
    defecto: caso.defecto,
    deducciones: caso.deducciones,
    veredicto: "coincide",
    veredictoHastaCuotaIntegra: "coincide",
    sustituciones: [],
    motivos: [],
    mensajeMotor: null,
    empates: 0,
    origenes: [],
    campos: CAMPOS_CONTRASTE.map((campo) => {
      const valor = importe(campo)
      const comun = { campo, casilla: null, arrastre: false } as const
      if (valor === undefined) {
        return {
          ...comun,
          esperado: null,
          obtenido: null,
          delta: null,
          estado: NO_EXPUESTOS.has(campo) ? "no_expuesto" : "sin_oraculo",
        }
      }
      return {
        ...comun,
        esperado: valor,
        obtenido: valor,
        delta: 0,
        estado: "coincide",
      }
    }),
  }
}

const soloCaso = (suite: SuiteContraste, id: string) => ({
  ...suite,
  casos: suite.casos.filter((c) => c.id === id),
})

const celdaEn = (
  celdas: ReadonlyArray<CeldaTerminado>,
  caso: CasoContraste,
  componente: CeldaTerminado["componente"]
) =>
  celdas.find(
    (c) =>
      c.ejercicio === caso.ejercicio &&
      c.territorio === RESIDENCIAS[caso.territorio] &&
      c.componente === componente
  )!

describe("precedencia de Open solo entre hechos equivalentes", () => {
  it("un acierto de Open sobre otro contribuyente no anula el rojo del banco", () => {
    // Castilla-La Mancha 2025: N013 (alquiler de 30.000 € y dos hijos) frente a
    // open2025-castilla-la-mancha-03 (salario de 30.000 €, sin hijos).
    const suiteOpen = soloCaso(open, "open2025-castilla-la-mancha-03")
    const salarial = suiteOpen.casos[0]!
    const n013 = unCentimoMas(soloCaso(banco, "N013").casos[0]!)
    const suiteBanco = { ...banco, casos: [n013] }
    expect(salarial.hechos).not.toEqual(n013.hechos)
    const matriz = matrizTerminado({
      cobertura,
      suites: [
        { suite: suiteOpen, resultados: [aciertoSimulado(salarial)] },
        contrastada(suiteBanco),
      ],
    })
    for (const componente of ["escala-general", "minimos"] as const) {
      const celda = celdaEn(matriz.celdas, n013, componente)
      expect(celda.estado, componente).toBe("rojo")
      expect(celda.causas, componente).toContainEqual(
        expect.objectContaining({
          _tag: "Discrepancia",
          rol: "regresion",
          caso: "N013",
          campo: "cuota_integra_total",
          esperado: 565501,
          obtenido: 565500,
          delta: -1,
        })
      )
      expect(celda.discrepanciaOraculos, componente).toEqual({
        precedencia: "sin_equivalencia",
        open: "coincide",
        regresion: "discrepa",
        casosOpen: [salarial.id],
        casosRegresion: ["N013"],
      })
    }
    expect(matriz.terminado).toBe(false)
    expect(matrizTerminadoMarkdown(matriz)).toContain(
      `Open coincide en ${salarial.id}, pero sin caso equivalente (mismos hechos y casilla) que anule el rojo del banco en N013`
    )
  })

  it("Open solo anula la casilla que confirma: un rojo del banco en otra casilla de los mismos hechos se mantiene", () => {
    const caso = casoVerde()
    // Open confirma la cuota íntegra; el banco discrepa en la cuota líquida, que Open no fija.
    const soloIntegra: CasoContraste = {
      ...caso,
      esperado: Object.fromEntries(
        Object.entries(caso.esperado).filter(
          ([campo]) => !campo.startsWith("cuota_liquida")
        )
      ),
    }
    const liquidaDesplazada: CasoContraste = {
      ...caso,
      esperado: {
        ...caso.esperado,
        cuota_liquida_total: caso.esperado.cuota_liquida_total! + 1,
      },
    }
    const celda = matrizTerminado({
      cobertura,
      suites: [
        contrastada(suiteCon("verdad", [soloIntegra])),
        contrastada(suiteCon("regresion", [liquidaDesplazada])),
      ],
    }).celdas.find(
      (c) =>
        c.ejercicio === caso.ejercicio &&
        c.territorio === RESIDENCIAS[caso.territorio] &&
        c.componente === "escala-general"
    )!
    expect(celda.estado).toBe("rojo")
    expect(celda.causas).toEqual([
      expect.objectContaining({
        _tag: "Discrepancia",
        rol: "regresion",
        campo: "cuota_liquida_total",
        delta: -1,
      }),
    ])
  })
})

describe("Open sin comparación efectiva queda a la vista", () => {
  it("Aragón 2025: el C300 que solo fija 0500 sigue en pendientesOpen y en el informe junto al verde del banco", () => {
    const suiteOpen = soloCaso(
      open,
      "open2025-c300-extension-territorio-aragon"
    )
    const c300 = suiteOpen.casos[0]!
    expect(Object.keys(c300.esperado)).toEqual(["base_liquidable_general"])
    const matriz = matrizTerminado({
      cobertura,
      suites: [
        { suite: suiteOpen, resultados: [aciertoSimulado(c300)] },
        contrastada(banco),
      ],
    })
    const celda = celdaEn(matriz.celdas, c300, "minimos")
    expect(celda.estado).toBe("verde_casilla")
    expect(celda.pendientesOpen).toEqual([
      {
        _tag: "SinComparacion",
        suite: "renta-web-open",
        rol: "verdad",
        caso: c300.id,
        noExpuestos: [],
        sinCasilla: ["cuota_integra_total", "cuota_liquida_total"],
      },
    ])
    expect(matrizTerminadoMarkdown(matriz)).toContain(
      `- **2025 ${RESIDENCIAS[c300.territorio]} minimos** (verde solo contra casilla): ${c300.id} (renta-web-open, verdad): sin comparación efectiva; el oráculo no fija \`cuota_integra_total\`, \`cuota_liquida_total\``
    )
  })

  it("un campo que el motor no expone no se convierte en discrepancia y queda señalado junto al banco en verde", () => {
    const caso = casoVerde()
    const soloMinimo: CasoContraste = {
      ...caso,
      esperado: {
        base_liquidable_general: caso.esperado.base_liquidable_general!,
        minimo_estatal: caso.esperado.minimo_estatal! + 100,
      },
    }
    const matriz = matrizTerminado({
      cobertura,
      suites: [
        contrastada(suiteCon("verdad", [soloMinimo])),
        contrastada(suiteCon("regresion", [caso])),
      ],
    })
    const celda = celdaEn(matriz.celdas, caso, "minimos")
    expect(celda.estado).toBe("verde_casilla")
    expect(celda.pendientesOpen).toEqual([
      expect.objectContaining({
        _tag: "SinComparacion",
        caso: caso.id,
        noExpuestos: ["minimo_estatal"],
      }),
    ])
    expect(matrizTerminadoMarkdown(matriz)).toContain(
      "el oráculo fija `minimo_estatal` y el motor no lo expone"
    )
  })

  it("el informe lista todas las referencias pendientes de Open", () => {
    const matriz = matrizTerminado({
      cobertura,
      suites: [contrastada(open, MOTOR_INEXPRESABLE), contrastada(banco)],
    })
    const informe = matrizTerminadoMarkdown(matriz)
    const seccion = informe.slice(
      informe.indexOf("## Casos de Open sin contrastar"),
      informe.indexOf("## Causas de las celdas pendientes")
    )
    const referencias = matriz.celdas.flatMap((c) => c.pendientesOpen)
    expect(referencias).toHaveLength(open.casos.length * 3)
    for (const celda of matriz.celdas.filter(
      (c) => c.pendientesOpen.length > 0
    )) {
      const linea = seccion
        .split("\n")
        .find((l) =>
          l.startsWith(
            `- **${celda.ejercicio} ${celda.territorio} ${celda.componente}**`
          )
        )
      expect(linea, `${celda.ejercicio} ${celda.territorio}`).toBeDefined()
      for (const p of celda.pendientesOpen) {
        expect(linea).toContain("caso" in p ? p.caso : "")
      }
    }
  })
})

describe("gastos del art. 19.2.d de los C300", () => {
  it("conservan por separado sindicato (123,45 €) y colegio profesional (499,99 €)", () => {
    const c300 = open.casos.filter((c) => c.categoria === "c300-territorios")
    expect(c300).toHaveLength(5)
    for (const caso of c300) {
      expect(caso.hechos.trabajo, caso.id).toEqual({
        integro: 2500017,
        cotizacionesTrabajador: 163002,
        prolongacionLaboralTras65: false,
        gastosDefensaJuridica: 29999,
        cuotasSindicales: 12345,
        cuotasColegioProfesionalObligatorio: 49999,
      })
      expect(caso.esperado, caso.id).toEqual({
        base_liquidable_general: 2044672,
      })
      expect(caso.hechosTexto, caso.id).toContain(
        "cuotas sindicales 123,45 €, colegio profesional obligatorio 499,99 €"
      )
    }
  })
})
