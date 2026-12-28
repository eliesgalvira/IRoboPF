// @effect-diagnostics effect/strictEffectProvide:off
import { Effect, Schema } from "effect"
import { assert, describe, expect, it } from "@effect/vitest"

import banco from "./fixtures/banco-ahorro-2012-2026.json"
import {
  CatalogoNormativo,
  SinCobertura,
} from "../lib/catalogo/catalogo-normativo"
import datosTarifasMinimos from "../lib/catalogo/datos/tarifas-minimos-2012-2026.json"
import { cuotaEscala } from "../lib/catalogo/escala"
import {
  type Aplicacion,
  CatalogoSerializado,
  type ConceptoMinimo,
  type FechaCivil,
  type Gravamen,
  type Residencia,
  residencias,
} from "../lib/catalogo/esquema"
import {
  casillasModelo100,
  empatesDeMedioCentimo,
  calcularCuotasAhorro,
  type CuotaAhorroGravamen,
  type CuotasAhorro,
  type HechosCuotasAhorro,
} from "../lib/dominio/irpf/cuotas/ahorro/cuotas-ahorro"
import {
  EscalaAhorroNoDeterminada,
  type NormativaAhorro,
  resolverNormativaAhorro,
} from "../lib/dominio/irpf/cuotas/ahorro/normativa-ahorro"
import {
  type AnioFiscal,
  aniosFiscalesLegacy,
} from "../lib/dominio/normativa/anio-fiscal"

const fecha = (valor: string) => valor as FechaCivil

// Las escalas salen del catálogo C1: se resuelve una vez cada ejercicio y
// residencia al devengo ordinario.
const { identidad, normativas } = await Effect.runPromise(
  Effect.gen(function* () {
    const catalogo = yield* CatalogoNormativo
    const resueltas = yield* Effect.forEach(
      aniosFiscalesLegacy.flatMap((ejercicio) =>
        residencias.map((residencia) => ({ ejercicio, residencia }))
      ),
      ({ ejercicio, residencia }) =>
        resolverNormativaAhorro({
          residencia,
          devengo: fecha(`${ejercicio}-12-31`),
        }).pipe(Effect.map((n) => [`${ejercicio}|${residencia}`, n] as const))
    )
    return { identidad: catalogo.identidad, normativas: new Map(resueltas) }
  }).pipe(Effect.provide(CatalogoNormativo.layer))
)

const normativaAhorro = (
  ejercicio: AnioFiscal,
  residencia: Residencia
): NormativaAhorro => {
  const normativa = normativas.get(`${ejercicio}|${residencia}`)
  assert(normativa !== undefined, `${ejercicio} ${residencia} sin resolver`)
  return normativa
}

const liquidar = (
  ejercicio: AnioFiscal,
  {
    residencia,
    general,
    ahorro,
    minimoEstatal,
    minimoAutonomico = minimoEstatal,
  }: {
    readonly residencia: Residencia
    readonly general: number
    readonly ahorro: number
    readonly minimoEstatal: number
    readonly minimoAutonomico?: number
  }
): CuotasAhorro =>
  calcularCuotasAhorro(normativaAhorro(ejercicio, residencia), {
    baseLiquidableGeneralCentimos: general,
    baseLiquidableAhorroCentimos: ahorro,
    minimoPersonalYFamiliarCentimos: {
      estatal: minimoEstatal,
      autonomico: minimoAutonomico,
    },
  })

describe("cuotas del ahorro casilla a casilla", () => {
  it("Madrid 2013 (AH-03): se redondea cada casilla de escala, no la suma", () => {
    // Tres hijos de 7, 9 y 11 años con un único titular. Mínimo estatal
    // 5.151 + 1.836 + 2.040 + 3.672 = 12.699; madrileño, con el tercer hijo
    // a 4.039,20, 13.066,20. Base general 0; ahorro 30.000.
    // 460 = 570 + 11.301 × 10,5 % = 1.756,605: medio céntimo exacto → 1.756,61.
    // 461 = 570 + 10.933,80 × 10,5 % = 1.718,049 → 1.718,05.
    // 462 = 120 + 11.301 × 4 % = 572,04.
    // Redondear la suma exacta 4.046,694 da 4.046,69 (la cifra de la PR #25),
    // y desempatar 460 al par también: 1.756,60 + 572,04 + 1.718,05.
    const cuotas = liquidar(2013, {
      residencia: "madrid",
      general: 0,
      ahorro: 3_000_000,
      minimoEstatal: 1_269_900,
      minimoAutonomico: 1_306_620,
    })

    expect(casillasModelo100(cuotas)).toEqual({
      "419": 3_000_000,
      "440": 1_269_900,
      "442": 1_306_620,
      "458": 1_730_100,
      "459": 1_693_380,
      "460": 175_661,
      "461": 171_805,
      "462": 57_204,
      "463": 232_865,
      "464": 171_805,
    })
    expect(cuotas.cuotaCentimos).toBe(404_670)
    expect(
      empatesDeMedioCentimo(cuotas).map(({ casilla, exacto }) => [
        casilla,
        exacto.toString(),
      ])
    ).toEqual([["460", "1756.605"]])
  })

  it("Castilla y León 2014 (AH-01): la base neta de mínimo cae al tramo del 6 % del complemento", () => {
    // Mínimos 5.151; base general 0; ahorro 30.001; bases netas 24.850.
    // 538 = 539 = 570 + 18.850 × 10,5 % = 2.549,25.
    // 540 = 840 + 850 × 6 % = 891.
    // Minorar la cuota con la del mínimo, la regla de 2015, daría 6.298,56.
    const cuotas = liquidar(2014, {
      residencia: "castilla-y-leon",
      general: 0,
      ahorro: 3_000_100,
      minimoEstatal: 515_100,
    })

    expect(casillasModelo100(cuotas)).toEqual({
      "495": 3_000_100,
      "518": 515_100,
      "520": 515_100,
      "536": 2_485_000,
      "537": 2_485_000,
      "538": 254_925,
      "539": 254_925,
      "540": 89_100,
      "541": 344_025,
      "542": 254_925,
    })
    expect(cuotas.cuotaCentimos).toBe(598_950)
  })

  it("Illes Balears 2015: escalas y mínimos distintos en cada parte, cuota minorada por su propia escala", () => {
    // DA 31.ª.1 en la redacción del RDL 9/2015: escala estatal 9,5 / 10,5 /
    // 11,5 y autonómica 10 / 11 / 12. Contribuyente de 66 años: mínimo
    // estatal 5.550 + 1.150 = 6.700; balear 7.370, un 10 % más (Ley 13/2014,
    // DF 2.ª; el Manual de 2015 lo desglosa en 6.105 + 1.265).
    // Base general 0; ahorro 10.000.
    const cuotas = liquidar(2015, {
      residencia: "illes-balears",
      general: 0,
      ahorro: 1_000_000,
      minimoEstatal: 670_000,
      minimoAutonomico: 737_000,
    })

    expect(casillasModelo100(cuotas)).toEqual({
      "445": 1_000_000,
      "466": 670_000,
      "468": 737_000,
      "480": 99_000,
      "481": 104_000,
      "482": 64_350,
      "483": 75_070,
      "484": 34_650,
      "485": 28_930,
    })
    expect(cuotas.cuotaCentimos).toBe(63_580)
  })

  it("Andalucía 2025 (AH-02): con base general entre los dos mínimos solo queda remanente autonómico", () => {
    // Base general 5.650; mínimo estatal 5.550 y andaluz 5.790.
    // Remanentes 0 y 140: 0538 = 0; 0539 = 140 × 9,5 % = 13,30.
    const cuotas = liquidar(2025, {
      residencia: "andalucia",
      general: 565_000,
      ahorro: 600_000,
      minimoEstatal: 555_000,
      minimoAutonomico: 579_000,
    })

    expect(casillasModelo100(cuotas)).toMatchObject({
      "0522": 0,
      "0524": 14_000,
      "0538": 0,
      "0539": 1_330,
      "0540": 57_000,
      "0541": 55_670,
    })
  })

  it("Asturias 2025 (N132): la cuota resta las casillas ya consignadas, no los importes exactos", () => {
    // Base general 800; ahorro 6.500,01; mínimo estatal 5.550 y asturiano
    // 6.105. Remanentes 4.750 y 5.305.
    // 0537 = 570 + 500,01 × 10,5 % = 622,50105 → 622,50.
    // 0539 = 5.305 × 9,5 % = 503,975: medio céntimo exacto → 503,98.
    // 0541 = 622,50 - 503,98 = 118,52; restar los exactos daría 118,52605
    // → 118,53.
    const cuotas = liquidar(2025, {
      residencia: "asturias",
      general: 80_000,
      ahorro: 650_001,
      minimoEstatal: 555_000,
      minimoAutonomico: 610_500,
    })

    expect(casillasModelo100(cuotas)).toMatchObject({
      "0524": 530_500,
      "0537": 62_250,
      "0539": 50_398,
      "0541": 11_852,
    })
  })

  it("una base general negativa no amplía el mínimo que pasa al ahorro", () => {
    // Base general -1.000: ninguna parte del mínimo 5.550 forma parte de la
    // base general y el ahorro recibe 5.550, no 6.550.
    // 0538 = 5.550 × 9,5 % = 527,25; 0540 = 990 - 527,25 = 462,75.
    const cuotas = liquidar(2025, {
      residencia: "madrid",
      general: -100_000,
      ahorro: 1_000_000,
      minimoEstatal: 555_000,
    })

    expect(casillasModelo100(cuotas)).toMatchObject({
      "0522": 555_000,
      "0538": 52_725,
      "0540": 46_275,
    })
  })

  it("2026 aplica la escala de la Ley 7/2024 sin inventar casillas del modelo pendiente", () => {
    const cuotas = liquidar(2026, {
      residencia: "madrid",
      general: 0,
      ahorro: 40_000_000,
      minimoEstatal: 555_000,
    })

    expect(cuotas.normativa.modelo._tag).toBe("ModeloPendiente")
    expect(casillasModelo100(cuotas)).toEqual({})
    // 35.940 + 100.000 × 15 % - 5.550 × 9,5 % = 50.412,75 por parte.
    expect(cuotas.estatal.cuota).toEqual({ casilla: null, centimos: 5_041_275 })
    expect(cuotas.cuotaCentimos).toBe(10_082_550)
  })
})

describe("escalas del ahorro frente a las cuotas impresas en el BOE", () => {
  // Cuota exacta en límites y bordes en céntimos. Las cuotas en los límites
  // son las impresas en la columna «Cuota íntegra» (o «Incremento en cuota
  // íntegra estatal»); en 2012-2014 los arts. 66 y 76 no imprimen cuota y los
  // 570 son derivados. 400.000 comprueba el último marginal.
  const puntos: ReadonlyArray<{
    readonly ejercicios: ReadonlyArray<AnioFiscal>
    readonly escalas: ReadonlyArray<"estatal" | "complemento" | "autonomica">
    readonly cuotas: ReadonlyArray<readonly [base: string, cuota: string]>
  }> = [
    {
      ejercicios: [2012, 2013, 2014],
      escalas: ["estatal", "autonomica"],
      cuotas: [
        ["6000", "570"],
        ["6000.01", "570.00105"],
        ["400000", "41940"],
      ],
    },
    {
      ejercicios: [2012, 2013, 2014],
      escalas: ["complemento"],
      cuotas: [
        ["6000", "120"],
        ["24000", "840"],
        ["24000.01", "840.0006"],
        ["400000", "23400"],
      ],
    },
    {
      ejercicios: [2015],
      escalas: ["estatal"],
      cuotas: [
        ["6000", "570"],
        ["50000", "5190"],
        ["400000", "45440"],
      ],
    },
    {
      ejercicios: [2015],
      escalas: ["autonomica"],
      cuotas: [
        ["6000", "600"],
        ["50000", "5440"],
        ["400000", "47440"],
      ],
    },
    {
      ejercicios: [2016, 2017, 2018, 2019, 2020],
      escalas: ["estatal", "autonomica"],
      cuotas: [
        ["6000", "570"],
        ["50000", "5190"],
        ["400000", "45440"],
      ],
    },
    {
      ejercicios: [2021, 2022],
      escalas: ["estatal", "autonomica"],
      cuotas: [
        ["50000", "5190"],
        ["200000", "22440"],
        ["400000", "48440"],
      ],
    },
    {
      ejercicios: [2023, 2024],
      escalas: ["estatal", "autonomica"],
      cuotas: [
        ["200000", "22440"],
        ["300000", "35940"],
        ["400000", "49940"],
      ],
    },
    {
      ejercicios: [2025, 2026],
      escalas: ["estatal", "autonomica"],
      cuotas: [
        ["200000", "22440"],
        ["300000", "35940"],
        ["400000", "50940"],
      ],
    },
  ]

  it.each(
    puntos.flatMap(({ ejercicios, escalas, cuotas }) =>
      ejercicios.flatMap((ejercicio) =>
        escalas.flatMap((escala) =>
          cuotas.map(([base, cuota]) => ({ ejercicio, escala, base, cuota }))
        )
      )
    )
  )(
    "$ejercicio $escala sobre $base = $cuota",
    ({ ejercicio, escala, base, cuota }) => {
      const normativa = normativaAhorro(ejercicio, "madrid")
      const regla =
        escala === "complemento"
          ? normativa._tag === "GravarBaseNetaDeMinimo"
            ? normativa.escalas.complemento.regla
            : undefined
          : normativa.escalas[escala].regla
      assert(regla !== undefined)
      const resultado = cuotaEscala(regla, base)
      assert(resultado._tag === "Exacta")

      expect(resultado.valor.toFixed()).toBe(cuota)
    }
  )
})

describe("contraste con el banco normativo ciego 2012-2026", () => {
  const casos = banco.casos as ReadonlyArray<
    (typeof banco.casos)[number] & {
      readonly ejercicio: AnioFiscal
      readonly hechos: HechosCuotasAhorro
    }
  >

  const proyectar = ({ sumandos, minoracion, cuota }: CuotaAhorroGravamen) => ({
    sumandos: sumandos.map(({ centimos }) => centimos),
    minoracion: minoracion === null ? null : minoracion.centimos,
    cuota: cuota.centimos,
  })

  const empates = (cuotas: CuotasAhorro) =>
    (["estatal", "autonomico"] as const).flatMap((gravamen) => [
      ...cuotas[gravamen].sumandos.flatMap(({ empateMedioCentimo }, i) =>
        empateMedioCentimo ? [`${gravamen}.sumandos.${i}`] : []
      ),
      ...(cuotas[gravamen].minoracion?.empateMedioCentimo === true
        ? [`${gravamen}.minoracion`]
        : []),
    ])

  const RESIDENCIAS: Readonly<Record<string, Residencia>> = {
    Andalucía: "andalucia",
    Aragón: "aragon",
    Asturias: "asturias",
    Canarias: "canarias",
    Cantabria: "cantabria",
    "Castilla y León": "castilla-y-leon",
    "Castilla-La Mancha": "castilla-la-mancha",
    Cataluña: "catalunya",
    Ceuta: "ceuta",
    "Comunitat Valenciana": "comunitat-valenciana",
    Extremadura: "extremadura",
    Galicia: "galicia",
    "Illes Balears": "illes-balears",
    "La Rioja": "la-rioja",
    Madrid: "madrid",
    Melilla: "melilla",
    Murcia: "murcia",
  }

  const liquidarCaso = ({
    ejercicio,
    territorio,
    hechos,
  }: (typeof casos)[number]) =>
    calcularCuotasAhorro(
      normativaAhorro(ejercicio, RESIDENCIAS[territorio] as Residencia),
      hechos
    )

  it.each(casos)("$id $territorio $ejercicio ($estado)", (caso) => {
    const { esperado, empates: empatesBanco } = caso
    const cuotas = liquidarCaso(caso)

    expect({
      estatal: proyectar(cuotas.estatal),
      autonomico: proyectar(cuotas.autonomico),
      empates: empates(cuotas),
    }).toEqual({ ...esperado, empates: empatesBanco })
  })

  it("los únicos importes de ahorro que decide el desempate son los nueve que señala el banco", () => {
    expect(
      casos.flatMap((caso) =>
        empatesDeMedioCentimo(liquidarCaso(caso)).map(
          ({ casilla, exacto }) =>
            `${caso.id} ${casilla ?? "sin casilla"} ${exacto.toString()}`
        )
      )
    ).toEqual([
      "N003 460 1756.605",
      "N019 538 373.445",
      "N019 539 373.445",
      "N028 628 156.655",
      "N028 697 156.655",
      "N044 538 156.655",
      "N044 539 156.655",
      "N132 0539 503.975",
      "N140 sin casilla 473.955",
    ])
  })
})

describe("cuotas del ahorro sobre el catálogo normativo C1", () => {
  const datos =
    Schema.decodeUnknownSync(CatalogoSerializado)(datosTarifasMinimos)

  const conAplicacion = (
    id: string,
    cambio: (a: Aplicacion) => ReadonlyArray<Aplicacion>
  ) => {
    assert(
      datos.aplicaciones.some((a) => a.id === id),
      `${id} no existe`
    )
    return {
      ...datos,
      aplicaciones: datos.aplicaciones.flatMap((a) =>
        a.id === id ? cambio(a) : [a]
      ),
    }
  }

  const pendiente = (a: Aplicacion): ReadonlyArray<Aplicacion> => [
    { ...a, adjudicacion: { ...a.adjudicacion, estado: "pendiente" } },
  ]

  const resolverCon = (
    entrada: unknown,
    residencia: Residencia,
    devengo: string
  ) =>
    resolverNormativaAhorro({ residencia, devengo: fecha(devengo) }).pipe(
      Effect.provide(CatalogoNormativo.layerDesde(entrada))
    )

  const referencias = ({ sumandos, minoracion }: CuotaAhorroGravamen) =>
    [...sumandos, ...(minoracion === null ? [] : [minoracion])].map(
      ({ escala }) => [escala.aplicacion, escala.regla.id]
    )

  it("cada casilla de escala conserva la identidad del catálogo y la aplicación que la rige", () => {
    const madrid = liquidar(2013, {
      residencia: "madrid",
      general: 0,
      ahorro: 3_000_000,
      minimoEstatal: 1_269_900,
      minimoAutonomico: 1_306_620,
    })

    expect(madrid.normativa.catalogo).toMatch(/^[0-9a-f]{64}$/)
    expect(madrid.normativa.catalogo).toBe(identidad)
    expect(madrid.normativa.cierre).toEqual({ _tag: "Cerrado" })
    expect(referencias(madrid.estatal)).toEqual([
      [
        "escala-ahorro/estatal/base/todas/2012-2014#ad440015",
        "escala:BOE-A-2006-20764:a66:BOE-A-2010-19703:t1",
      ],
      [
        "escala-ahorro/estatal/adicion/todas/2012-2013#176a3e16",
        "escala:BOE-A-2006-20764:datrigesimaquinta:BOE-A-2012-8745:t2",
      ],
    ])
    expect(referencias(madrid.autonomico)).toEqual([
      [
        "escala-ahorro/autonomico/base/todas/2012-2014#69704192",
        "escala:BOE-A-2006-20764:a76:BOE-A-2010-19703:t1",
      ],
    ])
    // 460 grava 11.301 € en el segundo segmento, leído del literal de la
    // Ley 39/2010 que fija los límites 6.000 y 6.000,01.
    const [casilla460] = madrid.estatal.sumandos
    assert(casilla460 !== undefined)
    expect(casilla460.segmento).toBe(1)
    expect(casilla460.escala.procedencia).toMatchObject([
      {
        edicion: { idOficial: "BOE-A-2006-20764" },
        evidencia: {
          localizador: { redaccion: "BOE-A-2010-19703" },
          literal: expect.stringContaining(
            "Hasta 6.000 euros Desde 6.000,01 euros en adelante"
          ),
        },
      },
    ])

    // Desde 2015 la minoración aplica la misma escala que la cuota.
    const asturias = liquidar(2025, {
      residencia: "asturias",
      general: 80_000,
      ahorro: 650_001,
      minimoEstatal: 555_000,
      minimoAutonomico: 610_500,
    })
    const autonomica2025 = [
      "escala-ahorro/autonomico/base/todas/2025-2026#d1ca20a3",
      "escala:BOE-A-2006-20764:a76:BOE-A-2024-26694:t1",
    ]
    expect(referencias(asturias.autonomico)).toEqual([
      autonomica2025,
      autonomica2025,
    ])

    const provisional = liquidar(2026, {
      residencia: "madrid",
      general: 0,
      ahorro: 40_000_000,
      minimoEstatal: 555_000,
    })
    expect(provisional.normativa.cierre._tag).toBe("ProvisionalAlCorte")
  })

  it.effect(
    "falla en cerrado si el catálogo no aprueba, no cubre o no casa con la operación del ejercicio",
    () =>
      Effect.gen(function* () {
        const baseEstatal2025 =
          "escala-ahorro/estatal/base/todas/2025-2026#5382e263"
        expect(
          yield* Effect.flip(
            resolverCon(
              conAplicacion(baseEstatal2025, pendiente),
              "asturias",
              "2025-12-31"
            )
          )
        ).toEqual(
          new EscalaAhorroNoDeterminada({
            residencia: "asturias",
            gravamen: "estatal",
            devengo: fecha("2025-12-31"),
            motivo: "AdjudicacionPendiente",
            aplicaciones: [baseEstatal2025],
          })
        )

        // El complemento de la DA 35.ª pendiente no se puede sumar ni omitir.
        const complemento2013 =
          "escala-ahorro/estatal/adicion/todas/2012-2013#176a3e16"
        expect(
          yield* Effect.flip(
            resolverCon(
              conAplicacion(complemento2013, pendiente),
              "madrid",
              "2013-12-31"
            )
          )
        ).toMatchObject({
          _tag: "EscalaAhorroNoDeterminada",
          motivo: "AdjudicacionPendiente",
          aplicaciones: [complemento2013],
        })

        // Sin el complemento de 2014 la base neta de mínimo quedaría a medias.
        expect(
          yield* Effect.flip(
            resolverCon(
              conAplicacion(
                "escala-ahorro/estatal/adicion/todas/2014-2014#edc958cc",
                () => []
              ),
              "castilla-y-leon",
              "2014-12-31"
            )
          )
        ).toMatchObject({
          _tag: "EscalaAhorroNoDeterminada",
          gravamen: "estatal",
          motivo: "AdicionesNoPrevistas",
          aplicaciones: [],
        })

        const sinAutonomica = yield* Effect.flip(
          resolverCon(
            conAplicacion(
              "escala-ahorro/autonomico/base/todas/2025-2026#d1ca20a3",
              () => []
            ),
            "asturias",
            "2025-12-31"
          )
        )
        expect(sinAutonomica).toBeInstanceOf(SinCobertura)
        expect(sinAutonomica).toMatchObject({
          residencia: "asturias",
          gravamen: "autonomico",
          componente: "escala-ahorro",
          devengo: "2025-12-31",
        })

        expect(
          yield* Effect.flip(resolverCon(datos, "madrid", "2027-12-31"))
        ).toBeInstanceOf(SinCobertura)
      })
  )

  it.effect(
    "los mínimos de los casos con nombre son los del catálogo, con el general por edad de Illes Balears",
    () =>
      Effect.gen(function* () {
        const catalogo = yield* CatalogoNormativo
        const minimoCentimos = (
          residencia: Residencia,
          gravamen: Gravamen,
          ejercicio: AnioFiscal,
          conceptos: ReadonlyArray<ConceptoMinimo | "generalMayor65">
        ) =>
          catalogo
            .consultar({
              residencia,
              gravamen,
              componente: "minimos",
              devengo: fecha(`${ejercicio}-12-31`),
            })
            .pipe(
              Effect.map((resolucion) => {
                assert(resolucion._tag === "Determinada")
                assert(resolucion.rama._tag === "Aplicable")
                const regla = resolucion.rama.regla.regla
                assert(regla._tag === "Minimos")
                return conceptos.reduce((total, concepto) => {
                  const cuantia =
                    concepto === "generalMayor65"
                      ? regla.generalMayor65
                      : regla.cuantias[concepto]
                  assert(cuantia !== null)
                  return total + Math.round(Number(cuantia) * 100)
                }, 0)
              })
            )

        const tresHijos = [
          "contribuyente.general",
          "descendientes.primero",
          "descendientes.segundo",
          "descendientes.tercero",
        ] as const
        const general = ["contribuyente.general"] as const
        // Contribuyente de 66 años: el general por edad sustituye al general.
        const mayor65 = ["contribuyente.adicional_mayor65"] as const
        const filas = [
          ["madrid", "estatal", 2013, tresHijos, 1_269_900],
          ["madrid", "autonomico", 2013, tresHijos, 1_306_620],
          ["castilla-y-leon", "estatal", 2014, general, 515_100],
          ["castilla-y-leon", "autonomico", 2014, general, 515_100],
          ["illes-balears", "estatal", 2015, [...general, ...mayor65], 670_000],
          [
            "illes-balears",
            "autonomico",
            2015,
            ["generalMayor65", ...mayor65],
            737_000,
          ],
          ["andalucia", "estatal", 2025, general, 555_000],
          ["andalucia", "autonomico", 2025, general, 579_000],
          ["asturias", "estatal", 2025, general, 555_000],
          ["asturias", "autonomico", 2025, general, 610_500],
        ] as const

        expect(
          yield* Effect.forEach(
            filas,
            ([residencia, gravamen, ejercicio, conceptos]) =>
              minimoCentimos(residencia, gravamen, ejercicio, conceptos)
          )
        ).toEqual(filas.map(([, , , , centimos]) => centimos))
      }).pipe(Effect.provide(CatalogoNormativo.layer))
  )
})
