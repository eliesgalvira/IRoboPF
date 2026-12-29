import { describe, expect, it } from "vitest"

import {
  CAMPOS_CONTRASTE,
  contrastarCaso,
  contrastarSuite,
  type Lecturas,
  type MotorContraste,
  type ResultadoCaso,
} from "./contrastar"
import type { CampoBanco, CasoContraste, SuiteContraste } from "./modelo"
import { MOTOR_CORTE1 } from "./motor-corte1"
import { cargarSuites } from "./suites"

const banco = cargarSuites().find(
  (s) => s.suite.nombre === "banco-normativo-2026-11-29"
)!.suite

/** Suite sintética de Renta WEB Open que solo muestra las casillas indicadas. */
const suiteOpenParcial = (
  id: string,
  casillas: ReadonlyArray<CampoBanco>
): SuiteContraste => {
  const caso = banco.casos.find((c) => c.id === id)!
  return {
    ...banco,
    nombre: `open-parcial-${id}`,
    oraculo: {
      tipo: "renta-web-open",
      rol: "verdad",
      descripcion: "Suite sintética parcial para fijar el comparador.",
    },
    casos: [
      {
        ...caso,
        esperado: Object.fromEntries(
          casillas.map((campo) => [campo, caso.esperado[campo]])
        ),
      },
    ],
  }
}

const campo = (resultado: ResultadoCaso, nombre: string) =>
  resultado.campos.find((c) => c.campo === nombre)!

/** Un motor que solo expone la cuota líquida total. */
const soloLiquidaTotal = (centimos: number): MotorContraste => ({
  nombre: "sintético",
  ejecutar: () => ({
    _tag: "Liquidacion",
    sustituciones: [],
    lecturas: { cuota_liquida_total: centimos },
    desempates: [],
  }),
})

describe("contraste con oráculos parciales", () => {
  it("N109 (Ceuta 2022): las dos cuotas líquidas bastan para detectar el exceso de 17.340,60 €", () => {
    const [resultado] = contrastarSuite(
      suiteOpenParcial("N109", [
        "cuota_liquida_estatal",
        "cuota_liquida_autonomica",
      ]),
      soloLiquidaTotal(2_890_100)
    )

    expect(campo(resultado!, "cuota_liquida_total")).toMatchObject({
      casilla: "0570+0571",
      esperado: 1_156_040,
      obtenido: 2_890_100,
      estado: "discrepa",
      delta: 1_734_060,
    })
    expect(resultado!.veredicto).toBe("discrepa")
    expect(resultado!.origenes).toEqual(["cuota_liquida_total"])
    // Sin ninguna casilla hasta la cuota íntegra, ese corte no se puede evaluar.
    expect(resultado!.veredictoHastaCuotaIntegra).toBe("sin_cobertura")
  })

  it("un oráculo sin ningún campo comparable nunca da el caso por coincidente", () => {
    const sinComparables: ReadonlyArray<ReadonlyArray<CampoBanco>> = [
      [],
      // El motor no expone las cuotas parciales ni los mínimos por separado.
      ["cuota_liquida_estatal", "minimo_estatal", "minimo_autonomico"],
      ["cuota_integra_estatal"],
    ]
    for (const casillas of sinComparables) {
      const [resultado] = contrastarSuite(
        suiteOpenParcial("N109", casillas),
        soloLiquidaTotal(1_156_040)
      )
      expect(
        resultado!.campos.every(
          (c) => c.estado === "sin_oraculo" || c.estado === "no_expuesto"
        )
      ).toBe(true)
      expect(resultado!.veredicto).toBe("sin_cobertura")
      expect(resultado!.veredictoHastaCuotaIntegra).toBe("sin_cobertura")
    }
  })

  it("las líquidas parciales del banco reconstruyen su cuota líquida total, escenarios incluidos", () => {
    const sinTotal = (caso: CasoContraste): CasoContraste => ({
      ...caso,
      esperado: Object.fromEntries(
        Object.entries(caso.esperado).filter(
          ([campo]) => campo !== "cuota_liquida_total"
        )
      ),
    })
    const conEscenario = banco.casos.filter(
      (c) => c.esperado.cuota_liquida_autonomica === null
    )
    expect(conEscenario).toHaveLength(6)
    for (const caso of banco.casos) {
      const modelo = banco.modelo100[String(caso.ejercicio)]
      expect(
        contrastarCaso(sinTotal(caso), modelo, MOTOR_CORTE1),
        caso.id
      ).toEqual(contrastarCaso(caso, modelo, MOTOR_CORTE1))
    }
  })
})

describe("empates de medio céntimo que señala el motor", () => {
  const n083 = banco.casos.find((c) => c.id === "N083")!
  const modelo = banco.modelo100[String(n083.ejercicio)]
  /** El motor da al céntimo el importe del banco en los 15 campos. */
  const exactas: Lecturas = Object.fromEntries(
    CAMPOS_CONTRASTE.map((c) => [
      c,
      c === "cuota_integra_total"
        ? n083.esperado.cuota_integra_estatal! +
          n083.esperado.cuota_integra_autonomica!
        : n083.esperado[c]!,
    ])
  )
  /** La reducción del art. 20 (5.564,985 €) desempatada a la baja. */
  const aLaBaja: Lecturas = {
    ...exactas,
    reduccion_art20: 556_498,
    base_imponible_general: 555_003,
    base_liquidable_general: 555_003,
  }
  const motor = (
    lecturas: Lecturas,
    desempates: ReadonlyArray<Lecturas>
  ): MotorContraste => ({
    nombre: "sintético",
    ejecutar: () => ({
      _tag: "Liquidacion",
      sustituciones: [],
      lecturas,
      desempates,
    }),
  })
  const sinCoincidir = (resultado: ResultadoCaso) =>
    Object.fromEntries(
      resultado.campos
        .filter((c) => c.estado !== "coincide")
        .map((c) => [c.campo, c.estado])
    )
  const TRES_CAMPOS = [
    "reduccion_art20",
    "base_imponible_general",
    "base_liquidable_general",
  ] as const

  it("solo los campos que mueve el desempate alternativo dejan de contar como acierto", () => {
    const resultado = contrastarCaso(n083, modelo, motor(exactas, [aLaBaja]))
    expect(sinCoincidir(resultado)).toEqual(
      Object.fromEntries(TRES_CAMPOS.map((c) => [c, "empate_mitad_arriba"]))
    )
    expect(campo(resultado, "reduccion_art20").admisibles).toEqual([
      556_499, 556_498,
    ])
    expect(resultado.veredicto).toBe("empate_pendiente")
  })

  it("si el banco desempata al contrario que el motor, es otro desempate", () => {
    const resultado = contrastarCaso(n083, modelo, motor(aLaBaja, [exactas]))
    expect(sinCoincidir(resultado)).toEqual(
      Object.fromEntries(TRES_CAMPOS.map((c) => [c, "empate_otro_desempate"]))
    )
  })

  it("una marca del motor no absuelve una discrepancia ni crea empates que no mueven nada", () => {
    const desviadas = {
      ...exactas,
      base_imponible_general: 555_100,
      base_liquidable_general: 555_100,
    }
    const discrepa = contrastarCaso(
      n083,
      modelo,
      motor(desviadas, [
        {
          ...desviadas,
          base_imponible_general: 555_101,
          base_liquidable_general: 555_101,
        },
      ])
    )
    expect(sinCoincidir(discrepa)).toEqual({
      base_imponible_general: "discrepa",
      base_liquidable_general: "discrepa",
    })
    expect(discrepa.veredicto).toBe("discrepa")
    expect(
      contrastarCaso(n083, modelo, motor(exactas, [exactas])).veredicto
    ).toBe("coincide")
  })

  describe("otra lectura de la norma", () => {
    // Sin empates declarados por el oráculo, como Open.
    const sinEmpates: CasoContraste = { ...n083, empates: [] }
    /** La reducción un céntimo mayor con otra lectura, y las bases detrás. */
    const otraLectura: Lecturas = {
      ...exactas,
      reduccion_art20: 556_500,
      base_imponible_general: 555_001,
      base_liquidable_general: 555_001,
    }
    const conLectura: MotorContraste = {
      nombre: "sintético",
      ejecutar: () => ({
        _tag: "Liquidacion",
        sustituciones: [],
        lecturas: exactas,
        desempates: [],
        lecturasNormativas: [otraLectura],
      }),
    }
    const con = (
      esperado: Partial<Lecturas>,
      caso: CasoContraste = sinEmpates
    ) =>
      contrastarCaso(
        { ...caso, esperado: { ...caso.esperado, ...esperado } },
        modelo,
        conLectura
      )

    it("el importe de cualquiera de las lecturas queda pendiente, nunca como acierto", () => {
      for (const resultado of [
        con({}),
        con({
          reduccion_art20: 556_500,
          base_imponible_general: 555_001,
          base_liquidable_general: 555_001,
        }),
      ]) {
        expect(sinCoincidir(resultado)).toEqual(
          Object.fromEntries(TRES_CAMPOS.map((c) => [c, "lectura_no_fijada"]))
        )
        expect(resultado.veredicto).toBe("lectura_pendiente")
      }
    })

    it("discrepa si ninguna lectura da el importe del oráculo", () => {
      // Con un empate de escala declarado no se exige una sola liquidación,
      // así que el campo tiene que discrepar por sí mismo.
      const conEmpateDeclarado: CasoContraste = {
        ...n083,
        empates: [
          {
            _tag: "Escala" as const,
            escala: "general_estatal",
            lado: "estatal" as const,
            signo: 1,
            baseEuros: 5550.02,
            sinRedondearEuros: 0.005,
          },
        ],
      }
      for (const caso of [sinEmpates, conEmpateDeclarado]) {
        const resultado = con({ base_liquidable_general: 555_000 }, caso)
        expect(campo(resultado, "base_liquidable_general").estado).toBe(
          "discrepa"
        )
        expect(resultado.veredicto).toBe("discrepa")
      }
    })

    it("discrepa si cada campo sale de una liquidación distinta", () => {
      // La reducción de la otra lectura con las bases de la principal.
      const resultado = con({ reduccion_art20: 556_500 })
      expect(sinCoincidir(resultado)).toEqual(
        Object.fromEntries(TRES_CAMPOS.map((c) => [c, "discrepa"]))
      )
      expect(resultado.veredicto).toBe("discrepa")
    })
  })
})
