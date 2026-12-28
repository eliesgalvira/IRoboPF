// @effect-diagnostics effect/strictEffectProvide:off
import { Effect, Schema } from "effect"
import { assert, describe, expect, it } from "@effect/vitest"

import {
  CatalogoNormativo,
  SinCobertura,
} from "../lib/catalogo/catalogo-normativo"
import datosTarifasMinimos from "../lib/catalogo/datos/tarifas-minimos-2012-2026.json"
import { cuotaEscala } from "../lib/catalogo/escala"
import {
  type Aplicacion,
  CatalogoSerializado,
  type FechaCivil,
  type Gravamen,
  type ReglaEscala,
  type Residencia,
  residencias,
} from "../lib/catalogo/esquema"
import {
  calcularCuotaGeneral,
  type CuotaGeneral,
  empatesDeMedioCentimo,
  type HechosCuotaGeneral,
} from "../lib/dominio/irpf/cuota-general/cuota-general"
import {
  calcularDeduccionCeutaMelilla,
  type BaseConRentasCeutaMelilla,
  type DeduccionCeutaMelilla,
} from "../lib/dominio/irpf/cuota-general/deduccion-ceuta-melilla"
import {
  type NormativaCuotaGeneral,
  resolverNormativaCuotaGeneral,
} from "../lib/dominio/irpf/cuota-general/normativa-cuota-general"
import type { IdPaso } from "../lib/dominio/irpf/cuota-general/paso"
import {
  type AnioFiscal,
  aniosFiscalesLegacy,
} from "../lib/dominio/normativa/anio-fiscal"

const fecha = (valor: string) => valor as FechaCivil

// Las escalas salen del catálogo C1: se resuelve una vez cada ejercicio y
// residencia al devengo ordinario.
const { catalogo, normativas } = await Effect.runPromise(
  Effect.gen(function* () {
    const servicio = yield* CatalogoNormativo
    const resueltas = yield* Effect.forEach(
      aniosFiscalesLegacy.flatMap((ejercicio) =>
        residencias.map((residencia) => ({ ejercicio, residencia }))
      ),
      ({ ejercicio, residencia }) =>
        resolverNormativaCuotaGeneral({
          residencia,
          devengo: fecha(`${ejercicio}-12-31`),
        }).pipe(Effect.map((n) => [`${ejercicio}|${residencia}`, n] as const))
    )
    return { catalogo: servicio, normativas: new Map(resueltas) }
  }).pipe(Effect.provide(CatalogoNormativo.layer))
)

const normativaGeneral = (
  ejercicio: AnioFiscal,
  residencia: Residencia
): NormativaCuotaGeneral => {
  const normativa = normativas.get(`${ejercicio}|${residencia}`)
  assert(normativa !== undefined, `${ejercicio} ${residencia} sin resolver`)
  return normativa
}

const hechos = (
  base: number,
  minimoEstatal: number,
  minimoAutonomico = minimoEstatal
): HechosCuotaGeneral => ({
  baseLiquidableGeneralCentimos: base,
  minimoPersonalYFamiliarCentimos: {
    estatal: minimoEstatal,
    autonomico: minimoAutonomico,
  },
  anualidades: null,
})

const cuota = (
  ejercicio: AnioFiscal,
  residencia: Residencia,
  base: number,
  minimoEstatal: number,
  minimoAutonomico = minimoEstatal
): CuotaGeneral =>
  Effect.runSync(
    calcularCuotaGeneral(
      normativaGeneral(ejercicio, residencia),
      hechos(base, minimoEstatal, minimoAutonomico)
    )
  )

const resolver = (residencia: Residencia, devengo: string) =>
  resolverNormativaCuotaGeneral({ residencia, devengo: fecha(devengo) }).pipe(
    Effect.provideService(CatalogoNormativo, catalogo)
  )

/** Cuota con devengo por fallecimiento en `devengo`. */
const cuotaAlDevengo = (
  devengo: string,
  residencia: Residencia,
  base: number,
  minimo: number
): CuotaGeneral =>
  Effect.runSync(
    resolver(residencia, devengo).pipe(
      Effect.flatMap((normativa) =>
        calcularCuotaGeneral(normativa, hechos(base, minimo))
      )
    )
  )

const paso = (resultado: CuotaGeneral, id: IdPaso, gravamen: Gravamen) => {
  const encontrado = resultado.pasos.find(
    (candidato) => candidato.id === id && candidato.gravamen === gravamen
  )
  assert(encontrado !== undefined, `${id} ${gravamen} sin paso`)
  return encontrado
}

const fuenteEscala = (
  resultado: CuotaGeneral,
  id: IdPaso,
  gravamen: Gravamen
) => {
  const { fuente } = paso(resultado, id, gravamen)
  assert(fuente._tag === "Escala")
  return fuente
}

/** Regla de la única rama aprobada de un gravamen. */
const reglaDe = (
  ejercicio: AnioFiscal,
  residencia: Residencia,
  gravamen: Gravamen
) => {
  const escala = normativaGeneral(ejercicio, residencia).escalas[gravamen]
  assert(escala._tag === "Determinada" && escala.rama._tag === "Aplicable")
  return escala.rama.regla.regla as ReglaEscala
}

const calculada = (resultado: DeduccionCeutaMelilla) => {
  if (resultado._tag !== "Calculada") {
    throw new Error(`Deducción pendiente: ${resultado.motivo}`)
  }
  return resultado
}

describe("escalas generales del catálogo C1", () => {
  it("ancla cada segmento en la cuota impresa, no en la integral de los marginales", () => {
    // Art. 63.1 LIRPF, redacción Ley 39/2010: «17.707,20 | 2.124,86 | … | 14».
    // Integrando, 17.707,20 × 12 % = 2.124,864 y 0,30 × 14 % lleva a
    // 2.124,906 → 2.124,91; la tabla manda 2.124,86 + 0,042 → 2.124,90.
    const sobreBase = paso(
      cuota(2013, "madrid", 1770750, 0),
      "escala-sobre-base",
      "estatal"
    )

    expect(sobreBase.exacto?.toString()).toBe("2124.902")
    expect(sobreBase.centimos).toBe(212490)
    expect(sobreBase.fuente).toMatchObject({ _tag: "Escala", segmento: 1 })
  })

  it("consume las escalas estatales y la DA 35.ª de cada ejercicio con sus cuotas impresas", () => {
    // Literales de los bloques a63 (Ley 39/2010), datrigesimaprimera
    // (RDL 9/2015) y datrigesimaquinta (RDL 20/2011) del texto consolidado.
    const cuotaEn = (regla: ReglaEscala, base: string) => {
      const resultado = cuotaEscala(regla, base)
      assert(resultado._tag === "Exacta")
      return resultado.valor.toFixed(2)
    }
    const complemento2012 = normativaGeneral(2012, "madrid").complemento
    assert(complemento2012?._tag === "Aplicable")
    const complemento = complemento2012.regla.regla as ReglaEscala

    expect([
      cuotaEn(reglaDe(2012, "madrid", "estatal"), "17707.2"),
      cuotaEn(reglaDe(2012, "madrid", "estatal"), "120000.2"),
      cuotaEn(reglaDe(2014, "madrid", "estatal"), "175000.2"),
      cuotaEn(reglaDe(2015, "madrid", "estatal"), "34000"),
      cuotaEn(reglaDe(2015, "madrid", "estatal"), "60000"),
      cuotaEn(complemento, "17707.2"),
      cuotaEn(complemento, "120000.2"),
      cuotaEn(complemento, "300000.2"),
    ]).toEqual([
      "2124.86",
      "22358.36",
      "34733.36",
      "4182.75",
      "8992.75",
      "132.80",
      "3714.52",
      "13964.52",
    ])
    expect(normativaGeneral(2015, "madrid").complemento).toBeNull()
  })

  it("aplica a Ceuta y Melilla la DT 15.ª hasta 2014, la DA 31.ª en 2015 y el art. 65 desde 2016", () => {
    const escala = (ejercicio: AnioFiscal, residencia: Residencia) => {
      const regla = reglaDe(ejercicio, residencia, "autonomico")
      return [
        regla.id.split(":")[2],
        regla.segmentos.map((s) => [s.desde.valor, s.tipo]),
      ]
    }

    expect(escala(2014, "melilla")).toEqual([
      "dtdecimoquinta",
      [
        ["0", "12"],
        ["17707.2", "14"],
        ["33007.2", "18.5"],
        ["53407.2", "21.5"],
      ],
    ])
    expect(escala(2015, "ceuta")).toEqual([
      "datrigesimaprimera",
      [
        ["0", "10"],
        ["12450", "12.5"],
        ["20200", "15.5"],
        ["34000", "19.5"],
        ["60000", "23.5"],
      ],
    ])
    expect(escala(2016, "melilla")[0]).toBe("a65")
    expect(escala(2016, "melilla")[1]).toEqual(
      reglaDe(2016, "melilla", "estatal").segmentos.map((s) => [
        s.desde.valor,
        s.tipo,
      ])
    )
  })

  it("Murcia 2022: la cláusula del Decreto-ley 4/2022 rige solo por encima de 60.000 €", () => {
    // Artículo único del DL 4/2022 y AEAT, IRPF 2022, 8.4.3.2: bases
    // superiores a 60.000 €. En el límite, 4.142,62 + 24.606 × 18,22 % =
    // 8.625,8332 → 8.625,83; por encima, 8.716,67 + exceso × 22,70 %.
    const sobreBase = (base: number) => {
      const p = paso(
        cuota(2022, "murcia", base, 555000),
        "escala-sobre-base",
        "autonomico"
      )
      assert(p.fuente._tag === "Escala")
      return [p.casilla, p.exacto?.toString(), p.centimos, p.fuente.segmento]
    }

    expect([5999999, 6000000, 6000001].map(sobreBase)).toEqual([
      ["0529", "8625.831378", 862583, 3],
      ["0529", "8625.8332", 862583, 3],
      ["0529", "8716.67227", 871667, 4],
    ])
    // [0531] = 5.550 × 9,6 % = 532,80; [0533] = 8.625,83 − 532,80.
    const limite = cuota(2022, "murcia", 6000000, 555000)
    expect(paso(limite, "escala-sobre-minimo", "autonomico").centimos).toBe(
      53280
    )
    expect(limite.autonomico.cuota).toEqual({
      casilla: "0533",
      centimos: 809303,
    })
  })

  it("Canarias 2015-2018 y 2020-2021: el exceso se mide desde los 12.450,01 € que imprime la tabla", () => {
    // BOE-A-2015-1113 y BOE-A-2020-1566: la segunda fila empieza en
    // 12.450,01 €. Base 12.450,05 € y mínimo 5.550 €.
    const filas = ([2015, 2016, 2017, 2018, 2020, 2021] as const).map(
      (ejercicio) => {
        const resultado = cuota(ejercicio, "canarias", 1245005, 555000)
        return [
          ejercicio,
          paso(resultado, "escala-sobre-base", "autonomico").exacto?.toString(),
          resultado.autonomico.cuota.centimos,
        ]
      }
    )

    expect(filas).toEqual([
      [2015, "1182.7548", 65550],
      [2016, "1182.7548", 65550],
      [2017, "1182.7548", 65550],
      [2018, "1182.7548", 65550],
      [2020, "1120.5046", 62100],
      [2021, "1120.5046", 62100],
    ])
  })
})

describe("cuota general contra el banco fiscal independiente", () => {
  // Casos del banco con base liquidable del ahorro nula y sin anualidades por
  // alimentos: sus cuotas íntegras son las de la base general. N082
  // (Canarias 2019) se calcula porque sus bases caen en el primer segmento,
  // que tiene anclaje; el segmento indeterminado está en 12.450,01-17.707,20.
  // [id, ejercicio, residencia, base liquidable general, mínimo estatal,
  //  mínimo autonómico, cuota íntegra estatal, cuota íntegra autonómica]
  const casos: ReadonlyArray<
    readonly [
      string,
      AnioFiscal,
      Residencia,
      number,
      number,
      number,
      number,
      number,
    ]
  > = [
    [
      "N004",
      2013,
      "castilla-la-mancha",
      1770720,
      515100,
      515100,
      160091,
      150674,
    ],
    [
      "N006",
      2014,
      "castilla-la-mancha",
      1469600,
      606900,
      606900,
      109994,
      94897,
    ],
    ["N007", 2014, "castilla-la-mancha", 1408400, 746700, 746700, 84367, 72787],
    [
      "N008",
      2024,
      "castilla-la-mancha",
      1950000,
      855000,
      855000,
      121650,
      121650,
    ],
    [
      "N009",
      2025,
      "castilla-la-mancha",
      2270000,
      555000,
      555000,
      196050,
      196050,
    ],
    ["N010", 2025, "castilla-la-mancha", 0, 555000, 555000, 0, 0],
    [
      "N012",
      2025,
      "castilla-la-mancha",
      3000000,
      675000,
      675000,
      294150,
      294150,
    ],
    [
      "N013",
      2025,
      "castilla-la-mancha",
      3000000,
      795000,
      795000,
      282750,
      282750,
    ],
    [
      "N014",
      2025,
      "castilla-la-mancha",
      9500000,
      1075000,
      1075000,
      1580450,
      1580450,
    ],
    [
      "N015",
      2025,
      "castilla-la-mancha",
      3000000,
      555000,
      555000,
      305550,
      305550,
    ],
    ["N017", 2013, "castilla-la-mancha", 100000, 515100, 515100, 0, 0],
    [
      "N023",
      2025,
      "castilla-la-mancha",
      9500000,
      1035000,
      1035000,
      1584250,
      1584250,
    ],
    [
      "N024",
      2025,
      "castilla-la-mancha",
      2900000,
      555000,
      555000,
      290550,
      290550,
    ],
    ["N025", 2025, "castilla-la-mancha", 900000, 555000, 555000, 32775, 32775],
    ["N026", 2012, "andalucia", 510000, 515100, 515100, 0, 0],
    ["N027", 2012, "aragon", 510001, 515100, 515100, 0, 0],
    ["N029", 2012, "asturias", 9500000, 1912500, 1912500, 1721331, 1478497],
    [
      "N030",
      2012,
      "illes-balears",
      9500000,
      1070100,
      1070100,
      1833344,
      1569919,
    ],
    ["N034", 2013, "illes-balears", 510000, 515100, 515100, 0, 0],
    ["N035", 2013, "canarias", 510001, 515100, 515100, 0, 0],
    ["N037", 2013, "cantabria", 9500000, 1213800, 1213800, 1815022, 1573818],
    [
      "N038",
      2013,
      "castilla-la-mancha",
      9500000,
      1654500,
      1654500,
      1758833,
      1499791,
    ],
    ["N042", 2014, "castilla-la-mancha", 510000, 515100, 515100, 0, 0],
    ["N043", 2014, "castilla-y-leon", 510001, 515100, 515100, 0, 0],
    ["N045", 2014, "catalunya", 9500000, 1912500, 1912500, 1721331, 1465996],
    ["N046", 2014, "extremadura", 9500000, 1070100, 1070100, 1833344, 1602153],
    ["N050", 2015, "extremadura", 555000, 555000, 555000, 0, 0],
    ["N051", 2015, "galicia", 555002, 555000, 555000, 0, 0],
    ["N053", 2015, "madrid", 9500000, 1375000, 1417500, 1552900, 1481660],
    ["N054", 2015, "murcia", 9500000, 2010000, 2010000, 1476700, 1544650],
    ["N058", 2016, "murcia", 555000, 555000, 555000, 0, 0],
    ["N059", 2016, "la-rioja", 555002, 555000, 555000, 0, 0],
    [
      "N061",
      2016,
      "comunitat-valenciana",
      9500000,
      2195000,
      2195000,
      1445050,
      1423709,
    ],
    ["N062", 2016, "ceuta", 9500000, 1270000, 1270000, 1561300, 1561300],
    ["N066", 2017, "ceuta", 555000, 555000, 555000, 0, 0],
    ["N067", 2017, "melilla", 555002, 555000, 555000, 0, 0],
    ["N069", 2017, "andalucia", 9500000, 1375000, 1375000, 1548700, 1611900],
    ["N070", 2017, "aragon", 9500000, 2010000, 2010000, 1472500, 1516650],
    ["N074", 2018, "aragon", 461750, 555000, 555000, 0, 0],
    ["N075", 2018, "asturias", 461752, 555000, 555000, 0, 0],
    [
      "N077",
      2018,
      "illes-balears",
      9500000,
      2195000,
      2280000,
      1445050,
      1404200,
    ],
    ["N078", 2018, "canarias", 9500000, 1270000, 1270000, 1561300, 1631617],
    ["N082", 2019, "canarias", 555000, 555000, 555000, 0, 0],
    ["N083", 2019, "cantabria", 555002, 555000, 555000, 0, 0],
    [
      "N085",
      2019,
      "castilla-la-mancha",
      9500000,
      1375000,
      1375000,
      1548700,
      1548700,
    ],
    [
      "N086",
      2019,
      "castilla-y-leon",
      9500000,
      2010000,
      2010000,
      1472500,
      1442278,
    ],
    ["N090", 2020, "castilla-y-leon", 555000, 555000, 555000, 0, 0],
    ["N091", 2020, "catalunya", 555002, 555000, 610500, 0, 0],
    ["N093", 2020, "extremadura", 9500000, 2195000, 2195000, 1445050, 1554675],
    ["N094", 2020, "galicia", 9500000, 1270000, 1270000, 1561300, 1602975],
    ["N098", 2021, "galicia", 555000, 555000, 555000, 0, 0],
    ["N099", 2021, "madrid", 555002, 555000, 555000, 0, 0],
    ["N101", 2021, "murcia", 9500000, 1375000, 1375000, 1548700, 1554818],
    ["N102", 2021, "la-rioja", 9500000, 2010000, 2010000, 1472500, 1568400],
    ["N106", 2022, "la-rioja", 555000, 555000, 555000, 0, 0],
    ["N107", 2022, "comunitat-valenciana", 555002, 555000, 610500, 0, 0],
    ["N109", 2022, "ceuta", 9500000, 2195000, 2195000, 1445050, 1445050],
    ["N110", 2022, "melilla", 9500000, 1270000, 1270000, 1561300, 1561300],
    ["N114", 2023, "melilla", 554950, 555000, 555000, 0, 0],
    ["N115", 2023, "andalucia", 554952, 555000, 579000, 0, 0],
    ["N117", 2023, "aragon", 9500000, 1375000, 1375000, 1548700, 1592010],
    ["N118", 2023, "asturias", 9500000, 2010000, 2010000, 1472500, 1489847],
    ["N122", 2024, "asturias", 555000, 555000, 555000, 0, 0],
    ["N123", 2024, "illes-balears", 555003, 555000, 555000, 0, 0],
    ["N125", 2024, "canarias", 9500000, 2195000, 2217000, 1445050, 1487352],
    ["N126", 2024, "cantabria", 9500000, 1270000, 1270000, 1561300, 1540350],
    ["N130", 2025, "cantabria", 555000, 555000, 555000, 0, 0],
    ["N131", 2025, "castilla-la-mancha", 555003, 555000, 555000, 0, 0],
    [
      "N133",
      2025,
      "castilla-y-leon",
      9500000,
      1375000,
      1375000,
      1548700,
      1518478,
    ],
    ["N134", 2025, "catalunya", 9500000, 2010000, 2010000, 1472500, 1492750],
    ["N138", 2026, "catalunya", 555000, 555000, 555000, 0, 0],
    ["N139", 2026, "extremadura", 555003, 555000, 555000, 0, 0],
    ["N141", 2026, "galicia", 9500000, 2195000, 2289400, 1445050, 1427180],
    ["N142", 2026, "madrid", 9500000, 1270000, 1363053, 1561300, 1421092],
    ["N146", 2018, "madrid", 1163125, 555000, 555000, 57772, 54731],
    ["N149", 2024, "asturias", 2225000, 1755000, 1755000, 62550, 65485],
  ]

  it("coincide al céntimo en los 76 casos", () => {
    const discrepancias = casos.flatMap(
      ([id, ejercicio, residencia, base, minE, minA, estatal, autonomica]) => {
        const resultado = cuota(ejercicio, residencia, base, minE, minA)
        const obtenido = [
          resultado.estatal.cuota.centimos,
          resultado.autonomico.cuota.centimos,
        ]
        return obtenido[0] === estatal && obtenido[1] === autonomica
          ? []
          : [{ id, esperado: [estatal, autonomica], obtenido }]
      }
    )

    expect(discrepancias).toEqual([])
  })

  it("marca el medio céntimo exactamente donde lo marca el banco", () => {
    const empates = casos.flatMap(
      ([id, ejercicio, residencia, base, minE, minA]) =>
        empatesDeMedioCentimo(
          cuota(ejercicio, residencia, base, minE, minA).pasos
        ).map((p) => [id, p.id, p.gravamen, p.casilla, p.exacto?.toString()])
    )

    expect(empates).toEqual([
      ["N037", "complemento-sobre-minimo", "estatal", "450", "91.035"],
      ["N094", "escala-sobre-minimo", "autonomico", "0531", "1212.125"],
      ["N139", "escala-sobre-minimo", "autonomico", null, "430.125"],
    ])
  })
})

describe("mecánica de la cuota general", () => {
  it("2012-2014: suma a la cuota de la escala el gravamen complementario, cada uno en su casilla", () => {
    // N030: Illes Balears 2012, base 95.000 €, mínimo 10.701 €.
    const resultado = cuota(2012, "illes-balears", 9500000, 1070100)

    expect(resultado.pasos.map((p) => [p.id, p.casilla, p.operacion])).toEqual([
      ["base-liquidable-general", "620", "Dato del caso"],
      ["minimo", "679", "Dato del caso"],
      ["minimo-en-base-general", "680", "mín([620], [679]); 0 si [620] ≤ 0"],
      ["escala-sobre-base", "689", expect.stringContaining("sobre [620]")],
      ["escala-sobre-minimo", "691", expect.stringContaining("sobre [680]")],
      [
        "complemento-sobre-base",
        "624",
        expect.stringContaining("datrigesimaquinta"),
      ],
      ["complemento-sobre-minimo", "625", expect.stringContaining("[680]")],
      ["cuota-escala-estatal", "626", "[689] − [691]"],
      ["cuota-complemento", "627", "[624] − [625]"],
      ["cuota-general", "693", "[626] + [627]"],
      ["minimo", "685", "Dato del caso"],
      ["minimo-en-base-general", "683", "mín([620], [685]); 0 si [620] ≤ 0"],
      ["escala-sobre-base", "690", expect.stringContaining("sobre [620]")],
      ["escala-sobre-minimo", "692", expect.stringContaining("sobre [683]")],
      ["cuota-general", "694", "[690] − [692]"],
    ])
    expect(resultado.estatal.cuota.centimos).toBe(1833344)
    expect(resultado.autonomico.cuota.centimos).toBe(1569919)
    expect(paso(resultado, "cuota-general", "estatal").fuente).toMatchObject({
      _tag: "Precepto",
      fundamento: {
        precepto: "LIRPF, DA 35.ª.1.a",
        redaccion: "BOE-A-2012-8745",
      },
    })
  })

  it("desde 2015 no hay complemento y la cuota estatal sale de la DA 31.ª.1 en 2015", () => {
    const resultado = cuota(2015, "madrid", 9500000, 1375000, 1417500)

    expect(resultado.estatal.complemento).toBeNull()
    expect(paso(resultado, "cuota-general", "estatal")).toMatchObject({
      casilla: "476",
      operacion: "[472] − [474]",
      fuente: {
        fundamento: {
          precepto: "LIRPF, art. 63.1 y DA 31.ª.1",
          redaccion: "BOE-A-2015-7765",
        },
      },
    })
  })

  it("con base inferior al mínimo, solo la base forma parte de la base general (art. 56.2)", () => {
    // N114: Melilla 2023, base 5.549,50 € y mínimo 5.550 €.
    const resultado = cuota(2023, "melilla", 554950, 555000)

    expect(resultado.estatal.minimoEnBaseGeneral.centimos).toBe(554950)
    expect(resultado.estatal.cuota.centimos).toBe(0)
    expect(cuota(2023, "melilla", -100000, 555000).estatal).toMatchObject({
      minimoEnBaseGeneral: { centimos: 0 },
      cuota: { centimos: 0 },
    })
  })

  it("cita la página del modelo publicado y deja sin casilla y provisional el ejercicio 2026", () => {
    const cerrado = cuota(2025, "madrid", 3000000, 555000)
    const pendiente = cuota(2026, "madrid", 3000000, 555000)

    expect(paso(cerrado, "escala-sobre-base", "estatal")).toMatchObject({
      casilla: "0528",
      modelo: { boe: "BOE-A-2026-7041", pagina: 42 },
    })
    expect(cerrado.normativa.cierre).toEqual({ _tag: "Cerrado" })
    expect(pendiente.normativa.modelo._tag).toBe("ModeloPendiente")
    expect(pendiente.normativa.cierre).toEqual({
      _tag: "ProvisionalAlCorte",
      corte: "2026-11-29",
    })
    expect(
      pendiente.pasos.filter((p) => p.casilla !== null || p.modelo !== null)
    ).toEqual([])
  })

  it("redondea al alza el medio céntimo de la escala del mínimo de Galicia 2025 (N150)", () => {
    const resultado = cuota(2025, "galicia", 4500000, 675000, 704050)

    expect(paso(resultado, "escala-sobre-minimo", "autonomico")).toMatchObject({
      casilla: "0531",
      centimos: 63365,
      empateMedioCentimo: true,
    })
  })
})

describe("escalas autonómicas con dos reglas", () => {
  it("Galicia 2014-2015 grava al 11,5 % hasta 17.707,20 € de base y aplica la tabla por encima, también al mínimo", () => {
    const hasta = cuota(2014, "galicia", 1770720, 0)
    const encima = cuota(2014, "galicia", 1770721, 515100)

    expect(paso(hasta, "escala-sobre-base", "autonomico")).toMatchObject({
      centimos: 203633,
      fuente: { seleccion: expect.stringContaining("≤ 17707.20 €") },
    })
    expect(paso(encima, "escala-sobre-base", "autonomico").centimos).toBe(
      212486
    )
    // La rama elegida por la base grava también el mínimo: 5.151 × 12 % de
    // la tabla, no el 11,5 % de la otra rama.
    const sobreBase = fuenteEscala(encima, "escala-sobre-base", "autonomico")
    const sobreMinimo = fuenteEscala(
      encima,
      "escala-sobre-minimo",
      "autonomico"
    )
    expect(sobreMinimo.escala.aplicacion.id).toBe(
      sobreBase.escala.aplicacion.id
    )
    expect(sobreMinimo.seleccion).toContain("> 17707.20 €")
    expect(paso(encima, "escala-sobre-minimo", "autonomico").centimos).toBe(
      61812
    )
  })

  it("aplica la escala vigente al devengo cuando el contribuyente fallece antes del cambio", () => {
    // Comunitat Valenciana 2022: 10 % hasta el 27-10, 9 % desde el 28-10.
    const sobreBase = (devengo: string) =>
      paso(
        cuotaAlDevengo(devengo, "comunitat-valenciana", 1000000, 0),
        "escala-sobre-base",
        "autonomico"
      ).centimos

    expect(sobreBase("2022-10-27")).toBe(100000)
    expect(sobreBase("2022-10-28")).toBe(90000)
    expect(sobreBase("2022-12-31")).toBe(90000)

    // Asturias 2025: el corte del 03-12 está aprobado en C1.
    const regla = (devengo: string) =>
      fuenteEscala(
        cuotaAlDevengo(devengo, "asturias", 1000000, 0),
        "escala-sobre-base",
        "autonomico"
      ).escala.regla.id
    expect(regla("2025-12-02")).toBe(
      "escala:BOE-A-2015-945:a2:BOE-A-2015-1764:t1"
    )
    expect(regla("2025-12-03")).toBe(
      "escala:BOE-A-2015-945:a2:BOE-A-2025-25707:t1"
    )
  })

  it.effect(
    "Comunitat Valenciana 2012: distingue las tres vigencias (art. 2 hasta el 09-01, DL 1/2012 del 10-01 al 30-12 y Ley 10/2012 el 31-12)",
    () =>
      Effect.gen(function* () {
        // La Ley 10/2012 rige el 31-12-2012; el DL 1/2012 del 10-01 al 30-12, ambos
        // con 34.733,36 € en 175.000,20 €; y el art. 2 Ley 13/1997 (BOE-A-2010-1279)
        // hasta el 09-01-2012.
        const antesDl = yield* calcularCuotaGeneral(
          yield* resolver("comunitat-valenciana", "2012-01-09"),
          hechos(17500020, 515100)
        )
        expect(
          paso(antesDl, "escala-sobre-base", "autonomico").centimos
        ).toBe(3411890)

        const junio = yield* calcularCuotaGeneral(
          yield* resolver("comunitat-valenciana", "2012-06-30"),
          hechos(17500020, 515100)
        )
        expect(paso(junio, "escala-sobre-base", "autonomico").centimos).toBe(
          3473336
        )

        const ordinario = cuota(2012, "comunitat-valenciana", 17500020, 515100)
        expect(
          paso(ordinario, "escala-sobre-base", "autonomico").centimos
        ).toBe(3473336)
        expect(ordinario.autonomico.cuota.centimos).toBe(3411524)
      })
  )
})

describe("cuota general sobre el catálogo normativo C1", () => {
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

  const calcularCon = (
    entrada: unknown,
    residencia: Residencia,
    devengo: string,
    hechosCaso: HechosCuotaGeneral
  ) =>
    resolverNormativaCuotaGeneral({ residencia, devengo: fecha(devengo) }).pipe(
      Effect.flatMap((normativa) =>
        calcularCuotaGeneral(normativa, hechosCaso)
      ),
      Effect.provide(CatalogoNormativo.layerDesde(entrada))
    )

  it("cada casilla de escala conserva la identidad del catálogo, la aplicación, la regla, el segmento y el literal", () => {
    // N037: Cantabria 2013, base 95.000 €, mínimo 12.138 €.
    const resultado = cuota(2013, "cantabria", 9500000, 1213800)

    expect(resultado.normativa.catalogo).toMatch(/^[0-9a-f]{64}$/)
    expect(resultado.normativa.catalogo).toBe(catalogo.identidad)
    expect(resultado.normativa.cierre).toEqual({ _tag: "Cerrado" })

    // Fila del literal de la que sale el anclaje de cada casilla: la
    // evidencia del segmento aplicado, con su edición conservada.
    const filas = resultado.pasos.flatMap((p) => {
      if (p.fuente._tag !== "Escala") {
        return []
      }
      const { escala, segmento } = p.fuente
      assert(escala.regla._tag === "Escala")
      const evidencia = escala.regla.segmentos[segmento]?.evidencia
      const fila = escala.procedencia.find((f) => f.evidencia.id === evidencia)
      assert(fila !== undefined, `${p.casilla} sin evidencia del segmento`)
      return [
        [
          p.casilla,
          escala.aplicacion.id,
          escala.regla.id,
          segmento,
          fila.edicion.idOficial,
          fila.evidencia.literal,
        ],
      ]
    })
    const estatal = [
      "escala-general/estatal/base/todas/2012-2014#6319d2e5",
      "escala:BOE-A-2006-20764:a63:BOE-A-2010-19703:t1",
    ]
    const complemento = [
      "escala-general/estatal/adicion/todas/2012-2013#44afa411",
      "escala:BOE-A-2006-20764:datrigesimaquinta:BOE-A-2012-8745:t1",
    ]
    const cantabria = [
      "escala-general/autonomico/base/cantabria/2012-2013#148365ff",
      "escala:BOCT-c-2008-90028:a1:BOE-A-2011-1651:t1",
    ]
    expect(filas).toEqual([
      [
        "446",
        ...estatal,
        3,
        "BOE-A-2006-20764",
        "53.407,20 | 8.040,86 | 66.593,00 | 21,5",
      ],
      ["449", ...estatal, 0, "BOE-A-2006-20764", expect.any(String)],
      [
        "448",
        ...complemento,
        3,
        "BOE-A-2006-20764",
        "53.407,20 | 1.050,80 | 66.593,00 | 4",
      ],
      ["450", ...complemento, 0, "BOE-A-2006-20764", expect.any(String)],
      [
        "447",
        ...cantabria,
        5,
        expect.any(String),
        "80.007,20 | 13.821,36 | 19.400,00 | 22,50",
      ],
      ["453", ...cantabria, 0, expect.any(String), expect.any(String)],
    ])
    expect(
      fuenteEscala(resultado, "escala-sobre-base", "estatal").escala.procedencia
    ).toContainEqual(
      expect.objectContaining({
        evidencia: expect.objectContaining({
          localizador: expect.objectContaining({
            bloque: "a63",
            redaccion: "BOE-A-2010-19703",
            fila: 4,
          }),
        }),
        edicion: expect.objectContaining({
          documentoSha256:
            "0f2c66867d3f7cfda7a02358adaac5e8e595109e83f6396e227e007b77ecca58",
        }),
      })
    )
  })

  it.effect(
    "falla en cerrado y no consigna ninguna cuota que dependa de una rama o un segmento sin determinar",
    () =>
      Effect.gen(function* () {
        // Murcia 2022 con la aplicación pendiente: ni [0529] ni [0533].
        const murcia =
          "escala-general/autonomico/base/murcia/2022-2022#3d2fc138"
        expect(
          yield* Effect.flip(
            calcularCon(
              conAplicacion(murcia, pendiente),
              "murcia",
              "2022-12-31",
              hechos(6000001, 555000)
            )
          )
        ).toMatchObject({
          _tag: "EscalaGeneralNoDeterminada",
          gravamen: "autonomico",
          motivo: "AdjudicacionPendiente",
          aplicaciones: [murcia],
          casilla: "0529",
        })

        // Canarias 2019: el anclaje «1.120.50» → 1.120,50 € ya está adjudicado
        // con BOE-A-2020-1566: base 20.000 € ([0529] = 2.046,07) y mínimo
        // autonómico 15.000 € ([0531] = 1.413,75) dan [0533] = 632,32 €.
        const canarias2019 = yield* calcularCuotaGeneral(
          normativaGeneral(2019, "canarias"),
          hechos(2000000, 555000, 1500000)
        )
        expect(canarias2019.autonomico.cuota.centimos).toBe(63_232)

        // Si un catálogo presenta un anclaje indeterminado, sigue fallando en cerrado.
        const canariasSinAnclaje = {
          ...datos,
          reglas: datos.reglas.map((r) =>
            r._tag === "Escala" &&
            r.id === "escala:BOC-j-2009-90008:a18bis:BOE-A-2019-860:t1"
              ? {
                  ...r,
                  segmentos: r.segmentos.map((s, idx) =>
                    idx === 1
                      ? {
                          ...s,
                          anclaje: {
                            _tag: "Indeterminado" as const,
                            literal: "1.120.50",
                            motivo: "Anclaje indeterminado sintético.",
                          },
                        }
                      : s
                  ),
                }
              : r
          ),
        }
        expect(
          yield* Effect.flip(
            calcularCon(
              canariasSinAnclaje,
              "canarias",
              "2019-12-31",
              hechos(2000000, 555000, 1500000)
            )
          )
        ).toMatchObject({
          _tag: "EscalaGeneralNoDeterminada",
          gravamen: "autonomico",
          motivo: "AnclajeIndeterminado",
          aplicaciones: [
            "escala-general/autonomico/base/canarias/2019-2019#2738d983",
          ],
          casilla: "0531",
        })

        // El complemento de la DA 35.ª pendiente no se puede sumar ni omitir.
        const complemento2013 =
          "escala-general/estatal/adicion/todas/2012-2013#44afa411"
        expect(
          yield* Effect.flip(
            calcularCon(
              conAplicacion(complemento2013, pendiente),
              "madrid",
              "2013-12-31",
              hechos(3000000, 515100)
            )
          )
        ).toMatchObject({
          motivo: "AdjudicacionPendiente",
          aplicaciones: [complemento2013],
          casilla: "448",
        })

        // Sin el complemento de 2014 el modelo quedaría con casillas vacías.
        expect(
          yield* Effect.flip(
            calcularCon(
              conAplicacion(
                "escala-general/estatal/adicion/todas/2014-2014#1089d91c",
                () => []
              ),
              "catalunya",
              "2014-12-31",
              hechos(3000000, 515100)
            )
          )
        ).toMatchObject({
          _tag: "EscalaGeneralNoDeterminada",
          gravamen: "estatal",
          motivo: "AdicionesNoPrevistas",
          aplicaciones: [],
        })

        const sinAutonomica = yield* Effect.flip(
          calcularCon(
            conAplicacion(murcia, () => []),
            "murcia",
            "2022-12-31",
            hechos(3000000, 555000)
          )
        )
        expect(sinAutonomica).toBeInstanceOf(SinCobertura)
        expect(sinAutonomica).toMatchObject({
          residencia: "murcia",
          gravamen: "autonomico",
          componente: "escala-general",
        })

        expect(
          yield* Effect.flip(resolver("madrid", "2027-12-31"))
        ).toBeInstanceOf(SinCobertura)
      })
  )
})

describe("deducción por rentas obtenidas en Ceuta o Melilla (art. 68.4)", () => {
  const base = (
    baseLiquidable: number,
    estatal: number,
    autonomico: number,
    enCiudad: number
  ): BaseConRentasCeutaMelilla => ({
    baseLiquidableCentimos: baseLiquidable,
    cuota: { estatal, autonomico },
    enCiudadCentimos: enCiudad,
  })
  const SIN_AHORRO = base(0, 0, 0, 0)

  // Residente con toda la base general obtenida en la ciudad y, si la hay,
  // base del ahorro obtenida fuera: cuotas íntegras del banco y cuota general
  // de este módulo.
  const deCasoDelBanco = (
    ejercicio: AnioFiscal,
    residencia: "ceuta" | "melilla",
    baseGeneral: number,
    baseAhorro: number,
    minimo: number,
    cuotaIntegra: readonly [number, number]
  ) => {
    const general = cuota(ejercicio, residencia, baseGeneral, minimo)
    const e = general.estatal.cuota.centimos
    const a = general.autonomico.cuota.centimos
    const deduccion = calculada(
      calcularDeduccionCeutaMelilla({
        ejercicio,
        situacion: { _tag: "Residente" },
        bases: {
          general: base(baseGeneral, e, a, baseGeneral),
          ahorro: base(baseAhorro, cuotaIntegra[0] - e, cuotaIntegra[1] - a, 0),
        },
      })
    )
    return {
      deduccion,
      cuotaLiquida: [
        cuotaIntegra[0] - deduccion.parte.estatal.centimos,
        cuotaIntegra[1] - deduccion.parte.autonomico.centimos,
      ],
    }
  }

  it("el medio céntimo exacto del total se desempata al alza o a la baja", () => {
    // 50 % de 10,01 € de cuotas: 5,005 €, y su mitad por gravamen.
    const hechos = {
      ejercicio: 2016,
      situacion: { _tag: "Residente" },
      bases: { general: base(100_000, 501, 500, 100_000), ahorro: SIN_AHORRO },
    } as const
    const arriba = calculada(calcularDeduccionCeutaMelilla(hechos))
    const abajo = calculada(calcularDeduccionCeutaMelilla(hechos, "mitadAbajo"))
    expect(arriba.total).toMatchObject({
      centimos: 501,
      empateMedioCentimo: true,
    })
    expect(abajo.total).toMatchObject({
      centimos: 500,
      empateMedioCentimo: true,
    })
    // 5,01 / 2 = 2,505 también empata; 5,00 / 2 no.
    expect(arriba.parte.estatal).toMatchObject({
      centimos: 251,
      empateMedioCentimo: true,
    })
    expect(abajo.parte.estatal).toMatchObject({
      centimos: 250,
      empateMedioCentimo: false,
    })
  })

  it("N062 (Ceuta 2016): 50 % de la suma de cuotas, mitad por gravamen", () => {
    const { deduccion, cuotaLiquida } = deCasoDelBanco(
      2016,
      "ceuta",
      9500000,
      0,
      1270000,
      [1561300, 1561300]
    )

    expect(deduccion.porcentaje).toBe(50)
    expect(deduccion.total).toMatchObject({ casilla: "654", centimos: 1561300 })
    expect(deduccion.parte.estatal).toMatchObject({
      casilla: "514",
      centimos: 780650,
    })
    expect(cuotaLiquida).toEqual([780650, 780650])
  })

  it("N109 y N110 (Ceuta y Melilla 2022): 60 % desde la Ley 6/2018", () => {
    const ceuta = deCasoDelBanco(
      2022,
      "ceuta",
      9500000,
      0,
      2195000,
      [1445050, 1445050]
    )
    const melilla = deCasoDelBanco(
      2022,
      "melilla",
      9500000,
      0,
      1270000,
      [1561300, 1561300]
    )

    expect(ceuta.deduccion.porcentaje).toBe(60)
    expect(ceuta.deduccion.total).toMatchObject({
      casilla: "0727",
      centimos: 1734060,
    })
    expect(ceuta.cuotaLiquida).toEqual([578020, 578020])
    expect(melilla.cuotaLiquida).toEqual([624520, 624520])
  })

  it("N104 y N105 (2021): solo la base general obtenida en la ciudad da derecho", () => {
    expect(
      deCasoDelBanco(2021, "ceuta", 1500000, 300000, 555000, [124650, 124650])
        .cuotaLiquida
    ).toEqual([66960, 66960])
    expect(
      deCasoDelBanco(2021, "melilla", 2800000, 924395, 555000, [366611, 366611])
        .cuotaLiquida
    ).toEqual([201281, 201281])
  })

  it("N063 (Melilla 2016): la deducción opera sobre la cuota íntegra recibida", () => {
    // La cuota íntegra del banco ya grava aparte la anualidad por alimentos
    // (art. 64, en la cuota general); aquí solo se deduce sobre ella.
    const deduccion = calculada(
      calcularDeduccionCeutaMelilla({
        ejercicio: 2016,
        situacion: { _tag: "Residente" },
        bases: {
          general: base(4500000, 481240, 481240, 4500000),
          ahorro: SIN_AHORRO,
        },
      })
    )

    expect(481240 - deduccion.parte.estatal.centimos).toBe(240620)
  })

  it("N057 (Ceuta 2015): reparte el total al 50 % entre gravámenes, como ordenan los arts. 67.1.b y 77.1", () => {
    // Modelo 100 de 2015, anexo A.2, p. 46: [641] = 50 % × (2.755,50 +
    // 2.867,75) = 2.811,625 → 2.811,63 y [505] = [506] = 50 % de [641] =
    // 1.405,815 → 1.405,82, ambos en empate de medio céntimo. El banco
    // deducía el 50 % de la cuota de cada gravamen por separado (2.271,29 y
    // 2.372,82 €); su caso N057 está corregido en `generar-banco.ts`.
    const { deduccion, cuotaLiquida } = deCasoDelBanco(
      2015,
      "ceuta",
      2800000,
      908135,
      555000,
      [364904, 380670]
    )

    expect(deduccion.total).toMatchObject({
      casilla: "641",
      centimos: 281163,
      empateMedioCentimo: true,
    })
    expect(deduccion.parte.estatal).toMatchObject({
      casilla: "505",
      centimos: 140582,
      empateMedioCentimo: true,
    })
    expect(deduccion.parte.autonomico.casilla).toBe("506")
    expect(cuotaLiquida).toEqual([224322, 240088])
  })

  it("pasa del 50 % al 60 % entre 2017 y 2018 y cita la redacción de cada año", () => {
    const deducir = (ejercicio: AnioFiscal) =>
      calculada(
        calcularDeduccionCeutaMelilla({
          ejercicio,
          situacion: { _tag: "Residente" },
          bases: {
            general: base(3000000, 100000, 100000, 3000000),
            ahorro: SIN_AHORRO,
          },
        })
      )
    const fundamento = (resultado: ReturnType<typeof deducir>) =>
      resultado.pasos.map((p) =>
        p.fuente._tag === "Precepto"
          ? [
              p.casilla,
              p.fuente.fundamento.precepto,
              p.fuente.fundamento.redaccion,
            ]
          : null
      )

    expect(deducir(2017).total.centimos).toBe(100000)
    expect(deducir(2018).total.centimos).toBe(120000)
    expect(fundamento(deducir(2018))).toEqual([
      [null, "LIRPF, art. 68.4", "BOE-A-2018-9268"],
      [null, "LIRPF, art. 68.4", "BOE-A-2018-9268"],
      ["0727", "LIRPF, art. 68.4", "BOE-A-2018-9268"],
      ["0560", "LIRPF, art. 67.1.b", "BOE-A-2014-12327"],
      ["0561", "LIRPF, art. 77.1.a", "BOE-A-2014-12327"],
    ])
  })

  it("residente de tres años: suma rentas de fuera hasta el importe neto obtenido en la ciudad", () => {
    const deduccion = calculada(
      calcularDeduccionCeutaMelilla({
        ejercicio: 2020,
        situacion: {
          _tag: "ResidenteTresAnios",
          fueraCentimos: { general: 2000000, ahorro: 0 },
          importeNetoObtenidoEnCiudadCentimos: 1500000,
        },
        bases: {
          general: base(6000000, 1000000, 1000000, 3000000),
          ahorro: SIN_AHORRO,
        },
      })
    )

    expect(deduccion.proporcional.general.parteCentimos).toBe(4500000)
    expect(deduccion.total.centimos).toBe(900000)
  })

  it("queda pendiente si las rentas de fuera superan el límite y están en las dos bases", () => {
    const resultado = calcularDeduccionCeutaMelilla({
      ejercicio: 2020,
      situacion: {
        _tag: "ResidenteTresAnios",
        fueraCentimos: { general: 1000000, ahorro: 1000000 },
        importeNetoObtenidoEnCiudadCentimos: 1500000,
      },
      bases: {
        general: base(6000000, 1000000, 1000000, 3000000),
        ahorro: base(1000000, 10000, 10000, 0),
      },
    })

    expect(resultado).toMatchObject({
      _tag: "Pendiente",
      motivo: expect.stringContaining("dos bases liquidables"),
    })
  })

  it("no residente: una base no positiva no aporta cuota y una parte mayor que la base queda pendiente", () => {
    const noResidente = calcularDeduccionCeutaMelilla({
      ejercicio: 2024,
      situacion: { _tag: "NoResidente" },
      bases: {
        general: base(-50000, 0, 0, 200000),
        ahorro: base(400000, 38000, 38000, 400000),
      },
    })
    const excedida = calcularDeduccionCeutaMelilla({
      ejercicio: 2024,
      situacion: { _tag: "Residente" },
      bases: {
        general: base(1000000, 50000, 50000, 1000001),
        ahorro: SIN_AHORRO,
      },
    })

    expect(calculada(noResidente).total.centimos).toBe(45600)
    expect(excedida._tag).toBe("Pendiente")
  })
})
