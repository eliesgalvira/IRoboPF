import Decimal from "decimal.js"
import { describe, expect, it } from "@effect/vitest"

import { calcularAlquilerVivienda } from "../alquiler-vivienda"
import type {
  AlquilerViviendaHabitual,
  DeduccionPreviaA2013,
  ViviendaHabitual,
} from "../entrada"
import { calcularViviendaHabitual } from "../vivienda-habitual"
import { cuotas, idsPasos } from "./entradas"

const vivienda = (
  cambios: Partial<ViviendaHabitual> = {}
): ViviendaHabitual => ({
  inversiones: [
    {
      _tag: "AdquisicionOConstruccion",
      cantidadesCentimos: 1_000_000,
      anteriorA2013: true,
    },
  ],
  deduccionPreviaA2013: { _tag: "Practicada" },
  tramoAutonomico: { _tag: "Supletorio" },
  ...cambios,
})

describe("vivienda habitual: art. 68.1 en 2012 y DT 18.ª desde 2013", () => {
  it.each([2012, 2013, 2020, 2026])(
    "%i: 7,5 % + 7,5 % sobre la base máxima de 9.040 €",
    (ejercicio) => {
      expect(cuotas(calcularViviendaHabitual(ejercicio, vivienda()))).toEqual({
        estatal: 67_800,
        autonomica: 67_800,
      })
    }
  )

  it("la cuenta vivienda comparte base en 2012 y queda fuera desde 2013", () => {
    const conCuenta = vivienda({
      inversiones: [
        {
          _tag: "AdquisicionOConstruccion",
          cantidadesCentimos: 500_000,
          anteriorA2013: true,
        },
        { _tag: "CuentaVivienda", cantidadesCentimos: 300_000 },
      ],
    })
    expect(cuotas(calcularViviendaHabitual(2012, conCuenta))).toEqual({
      estatal: 60_000,
      autonomica: 60_000,
    })
    expect(cuotas(calcularViviendaHabitual(2013, conCuenta))).toEqual({
      estatal: 37_500,
      autonomica: 37_500,
    })
  })

  it("la adecuación por discapacidad deduce 10 % + 10 % sobre 12.080 € aparte", () => {
    const resultado = calcularViviendaHabitual(
      2013,
      vivienda({
        inversiones: [
          {
            _tag: "AdquisicionOConstruccion",
            cantidadesCentimos: 1_000_000,
            anteriorA2013: true,
          },
          {
            _tag: "AdecuacionDiscapacidad",
            cantidadesCentimos: 1_500_000,
            anteriorA2013: true,
            terminacion: "antes-de-2017",
          },
        ],
      })
    )
    // 9.040 × 7,5 % + 12.080 × 10 % = 678 + 1.208.
    expect(cuotas(resultado)).toEqual({ estatal: 188_600, autonomica: 188_600 })
  })

  it("las obras en curso valen hasta 2016 y no en 2017", () => {
    const enCurso = vivienda({
      inversiones: [
        {
          _tag: "RehabilitacionOAmpliacion",
          cantidadesCentimos: 400_000,
          anteriorA2013: true,
          terminacion: "en-curso",
        },
      ],
    })
    expect(cuotas(calcularViviendaHabitual(2016, enCurso))).toEqual({
      estatal: 30_000,
      autonomica: 30_000,
    })
    expect(calcularViviendaHabitual(2017, enCurso)._tag).toBe("NoAplicable")
  })

  it("desde 2013 exige haber deducido antes de 2013", () => {
    const sinDeduccionPrevia = vivienda({
      deduccionPreviaA2013: { _tag: "NoPracticada" },
    })
    expect(calcularViviendaHabitual(2012, sinDeduccionPrevia)._tag).toBe(
      "Calculada"
    )
    expect(calcularViviendaHabitual(2013, sinDeduccionPrevia)._tag).toBe(
      "NoAplicable"
    )
  })

  describe("excepción del art. 68.1.2.º a 31-12-2012 (DT 18.ª.1)", () => {
    // Comprada en 2012 sin superar todavía lo deducido por la vivienda
    // anterior; el umbral se supera en 2013 y en 2014 hay 9.040 € elegibles.
    const comprada2012 = (deduccionPreviaA2013: DeduccionPreviaA2013) =>
      vivienda({
        inversiones: [
          {
            _tag: "AdquisicionOConstruccion",
            cantidadesCentimos: 904_000,
            anteriorA2013: true,
          },
        ],
        deduccionPreviaA2013,
      })

    it.each([
      "inversion-en-viviendas-anteriores",
      "ganancia-exenta-por-reinversion",
    ] as const)(
      "%s: deduce 678 € + 678 € en 2014 y cita la excepción",
      (supuesto) => {
        const resultado = calcularViviendaHabitual(
          2014,
          comprada2012({ _tag: "ExcepcionArticulo68_1_2", supuesto })
        )
        expect(cuotas(resultado)).toEqual({
          estatal: 67_800,
          autonomica: 67_800,
        })
        const requisito = resultado.pasos.find(
          (p) => p.id === "vivienda.requisito-deduccion-previa"
        )
        expect(requisito?.estado).toBe("verificado_boe")
        expect(requisito?.evidencias.map((e) => e.id.split("#")[1])).toEqual([
          "deduccion-previa",
          supuesto === "inversion-en-viviendas-anteriores"
            ? "vivienda-2-viviendas-anteriores"
            : "vivienda-2-reinversion",
        ])
        expect(requisito?.evidencias[0]?.literal).toContain(
          "salvo que hubiera resultado de aplicación lo dispuesto en el artículo 68.1.2.ª"
        )
        expect(requisito?.evidencias[1]?.literal).toMatch(/^(2\.º|Cuando)/)
      }
    )

    it("el mismo inmueble sin excepción no deduce", () => {
      expect(
        calcularViviendaHabitual(2014, comprada2012({ _tag: "NoPracticada" }))
          ._tag
      ).toBe("NoAplicable")
    })

    it("sin conocer el motivo queda pendiente", () => {
      const resultado = calcularViviendaHabitual(
        2014,
        comprada2012({ _tag: "MotivoDesconocido" })
      )
      expect(resultado._tag).toBe("Pendiente")
    })

    it.each([
      "sin-obligacion-de-declarar",
      "sin-cuota-integra-antes-de-2013",
    ] as const)(
      "%s: deduce con el criterio del TEAC, pendiente de verificar",
      (supuesto) => {
        const resultado = calcularViviendaHabitual(
          2014,
          comprada2012({ _tag: "SinDeduccionConDerecho", supuesto })
        )
        expect(cuotas(resultado)).toEqual({
          estatal: 67_800,
          autonomica: 67_800,
        })
        const requisito = resultado.pasos.find(
          (p) => p.id === "vivienda.requisito-deduccion-previa"
        )
        expect(requisito?.estado).toBe("pendiente_verificacion")
      }
    )
  })

  it("desde 2013 excluye la vivienda adquirida después de 2012", () => {
    const resultado = calcularViviendaHabitual(
      2014,
      vivienda({
        inversiones: [
          {
            _tag: "AdquisicionOConstruccion",
            cantidadesCentimos: 1_000_000,
            anteriorA2013: false,
          },
        ],
      })
    )
    expect(resultado._tag).toBe("NoAplicable")
    expect(idsPasos(resultado)).toEqual([
      "vivienda.requisito-deduccion-previa",
      "vivienda.requisitos-dt18",
    ])
  })

  it("el tramo aprobado por la Comunidad se usa y deja el paso pendiente de verificar", () => {
    const resultado = calcularViviendaHabitual(
      2015,
      vivienda({
        tramoAutonomico: {
          _tag: "AprobadoPorComunidad",
          porcentajeGeneral: "9",
          porcentajeAdecuacion: "12",
          fuente: "Ley autonómica de prueba",
        },
      })
    )
    expect(cuotas(resultado)).toEqual({ estatal: 67_800, autonomica: 81_360 })
    const autonomica = resultado.pasos.find(
      (p) => p.id === "vivienda.autonomica"
    )
    expect(autonomica?.estado).toBe("pendiente_verificacion")
    const estatal = resultado.pasos.find((p) => p.id === "vivienda.estatal")
    expect(estatal?.estado).toBe("verificado_boe")
  })
})

const alquiler = (
  regimen: AlquilerViviendaHabitual["regimen"] = {
    _tag: "Articulo687",
    contratoYPagosAntesDe2015: true,
    derechoADeduccionAntesDe2015: true,
  }
): AlquilerViviendaHabitual => ({ cantidadesCentimos: 1_200_000, regimen })

const BI = (euros: string) => new Decimal(euros)

describe("alquiler: art. 68.7 hasta 2014, DT 15.ª desde 2015", () => {
  it.each([
    ["15000", 45_426], // 9.040 × 10,05 % = 908,52
    ["17707.20", 45_426],
    ["20000", 29_152], // (9.040 − 1,4125 × 2.292,80) × 10,05 % = 583,04
  ])("base imponible %s: mitad en cada cuota", (base, mitad) => {
    expect(
      cuotas(calcularAlquilerVivienda(2014, BI(base), alquiler()))
    ).toEqual({ estatal: mitad, autonomica: mitad })
  })

  it("una base imponible de 24.107,20 € o más no deduce", () => {
    expect(
      calcularAlquilerVivienda(2014, BI("24107.20"), alquiler())._tag
    ).toBe("NoAplicable")
  })

  it("2012 también reparte al 50 % (art. 67.1.b en redacción de 2010)", () => {
    expect(
      cuotas(calcularAlquilerVivienda(2012, BI("15000"), alquiler()))
    ).toEqual({ estatal: 45_426, autonomica: 45_426 })
  })

  it("desde 2015 exige contrato y derecho a deducir anteriores a 2015", () => {
    const sinContrato = alquiler({
      _tag: "Articulo687",
      contratoYPagosAntesDe2015: false,
      derechoADeduccionAntesDe2015: true,
    })
    expect(calcularAlquilerVivienda(2014, BI("15000"), sinContrato)._tag).toBe(
      "Calculada"
    )
    expect(calcularAlquilerVivienda(2015, BI("15000"), sinContrato)._tag).toBe(
      "NoAplicable"
    )
    expect(
      cuotas(calcularAlquilerVivienda(2026, BI("15000"), alquiler()))
    ).toEqual({ estatal: 45_426, autonomica: 45_426 })
  })
})

describe("alquiler: art. 68.6 desde el RDL 29/2026", () => {
  const nuevo = alquiler({
    _tag: "Articulo686",
    otraVivienda: { _tag: "SinOtraVivienda" },
  })

  it("no existe antes de 2026", () => {
    expect(calcularAlquilerVivienda(2025, BI("20000"), nuevo)._tag).toBe(
      "NoAplicable"
    )
  })

  it.each([
    ["20000", 116_300], // 11.630 × 10 %
    ["23007.20", 116_300],
    ["28007.20", 58_150], // (11.630 − 1,163 × 5.000) × 10 %
  ])(
    "base imponible %s: 10 % íntegramente estatal, pendiente de verificar",
    (base, estatal) => {
      const resultado = calcularAlquilerVivienda(2026, BI(base), nuevo)
      expect(cuotas(resultado)).toEqual({ estatal, autonomica: 0 })
      const deduccion = resultado.pasos.find(
        (p) => p.id === "alquiler.deduccion"
      )
      expect(deduccion?.estado).toBe("pendiente_verificacion")
    }
  )

  it("una base imponible de 33.007,20 € o más no deduce", () => {
    expect(calcularAlquilerVivienda(2026, BI("33007.20"), nuevo)._tag).toBe(
      "NoAplicable"
    )
  })

  it("exige no tener otra vivienda a menos de 50 km", () => {
    const conOtra = alquiler({
      _tag: "Articulo686",
      otraVivienda: { _tag: "ConOtraVivienda" },
    })
    expect(calcularAlquilerVivienda(2026, BI("20000"), conOtra)._tag).toBe(
      "NoAplicable"
    )
  })

  it.each(["judicial", "administrativa"] as const)(
    "otra vivienda a 20 km bloqueada por resolución %s: 2.000 € pagados deducen 200 €",
    (resolucion) => {
      const resultado = calcularAlquilerVivienda(2026, BI("20000"), {
        cantidadesCentimos: 200_000,
        regimen: {
          _tag: "Articulo686",
          otraVivienda: { _tag: "UsoImpedidoPorResolucion", resolucion },
        },
      })
      expect(cuotas(resultado)).toEqual({ estatal: 20_000, autonomica: 0 })
      const requisito = resultado.pasos.find(
        (p) => p.id === "alquiler.requisito-otra-vivienda"
      )
      expect(requisito?.evidencias[0]?.literal).toContain(
        "salvo que exista una resolución administrativa o judicial que les impida su uso como residencia."
      )
    }
  )
})
