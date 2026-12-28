// @effect-diagnostics effect/strictEffectProvide:off
import Decimal from "decimal.js"
import { Cause, DateTime, Effect } from "effect"
import { describe, expect, it } from "@effect/vitest"

import { CatalogoNormativo } from "../lib/catalogo/catalogo-normativo"
import datosTarifasMinimos from "../lib/catalogo/datos/tarifas-minimos-2012-2026.json"
import type { ComunidadAutonoma } from "../lib/dominio/irpf/caso-fiscal-anual"
import {
  type EntradaParametrosComunidadAutonoma,
  type ParametrosComunidadAutonoma,
  ParametrosNormativosIrpf,
} from "../lib/dominio/irpf/comunidades/comunidad-autonoma"
import { calcularCuotaPorEscala } from "../lib/dominio/irpf/cuotas/escalas-gravamen"
import type { AnioFiscal } from "../lib/dominio/normativa/anio-fiscal"

const catalogo = await Effect.runPromise(
  CatalogoNormativo.asEffect().pipe(Effect.provide(CatalogoNormativo.layer))
)

const consultar = (entrada: EntradaParametrosComunidadAutonoma) =>
  ParametrosNormativosIrpf.use((servicio) =>
    servicio.obtenerParametrosComunidadAutonoma(entrada)
  ).pipe(Effect.provide(ParametrosNormativosIrpf.layer))

const obtener = (entrada: EntradaParametrosComunidadAutonoma) =>
  Effect.runSync(
    consultar(entrada).pipe(Effect.provideService(CatalogoNormativo, catalogo))
  )

interface Opciones {
  readonly fallecimiento?: string
  readonly general?: Decimal.Value
  readonly ahorro?: Decimal.Value
}

const parametros = (
  anio: AnioFiscal,
  comunidadAutonoma: ComunidadAutonoma,
  { ahorro, fallecimiento, general }: Opciones = {}
): ParametrosComunidadAutonoma => {
  const entrada: EntradaParametrosComunidadAutonoma = {
    anio,
    comunidadAutonoma,
    baseLiquidableGeneral:
      general === undefined ? undefined : new Decimal(general),
    baseLiquidableAhorro:
      ahorro === undefined ? undefined : new Decimal(ahorro),
    fechaFallecimiento:
      fallecimiento === undefined
        ? undefined
        : DateTime.toDateUtc(DateTime.makeUnsafe(fallecimiento)),
  }
  const resultado = obtener(entrada)
  if (resultado._tag !== "ParametrosComunidadAutonoma")
    throw new Error(resultado.motivo)
  return resultado
}

type Lectura = (p: ParametrosComunidadAutonoma) => Decimal
type Hecho = readonly [
  AnioFiscal,
  ComunidadAutonoma,
  Lectura,
  esperado: string,
  Opciones?,
]

const comprobar = (hechos: ReadonlyArray<Hecho>) => {
  for (const [anio, comunidad, lectura, esperado, opciones] of hechos)
    expect(
      lectura(parametros(anio, comunidad, opciones)).toString(),
      `${comunidad} ${anio} ${Object.values(opciones ?? {}).join(" ")}`
    ).toBe(esperado)
}

const limite =
  (i: number): Lectura =>
  (p) =>
    p.escalaAutonomica.tramos[i]![0]
const primerLimite = limite(0)
const primerTipo: Lectura = (p) => p.escalaAutonomica.tramos[0]![1]
const ultimoTipo: Lectura = (p) => p.escalaAutonomica.tramos.at(-1)![1]
const ultimoTipoEstatal: Lectura = (p) => p.escalaEstatalGeneral.at(-1)![1]
const general: Lectura = (p) => p.minimosAutonomicos.contribuyente.general
const mayor65: Lectura = (p) =>
  p.minimosAutonomicos.contribuyente.adicionalMayor65
const primerHijo: Lectura = (p) => p.minimosAutonomicos.descendientes.primero
const segundoHijo: Lectura = (p) => p.minimosAutonomicos.descendientes.segundo
const tercerHijo: Lectura = (p) => p.minimosAutonomicos.descendientes.tercero

describe("comunidad autónoma", () => {
  it("aplica la escala vigente en cada ejercicio", () => {
    comprobar([
      [2012, "asturias", (p) => p.escalaAutonomica.tramos[4]![1], "0.24"],
      [2012, "madrid", primerTipo, "0.116"],
      [2013, "simulada-estatal", primerTipo, "0.12"],
      [
        2014,
        "simulada-estatal",
        (p) => p.escalaEstatalGeneral[0]![1],
        "0.1275",
      ],
      [2014, "cantabria", primerTipo, "0.11"],
      [2015, "simulada-estatal", (p) => p.escalaEstatalGeneral[2]![0], "34000"],
      [2015, "simulada-estatal", primerTipo, "0.1"],
      [2015, "ceuta", primerTipo, "0.1"],
      [2016, "madrid", primerTipo, "0.095"],
      [2016, "comunitat-valenciana", primerTipo, "0.119"],
      [2017, "extremadura", primerTipo, "0.105"],
      [2018, "andalucia", primerTipo, "0.1"],
      [2019, "andalucia", primerTipo, "0.0975"],
      [2020, "madrid", primerTipo, "0.09"],
      [2020, "madrid", ultimoTipoEstatal, "0.225"],
      [2020, "madrid", limite(3), "53407.2"],
      [2021, "madrid", ultimoTipoEstatal, "0.245"],
      [2021, "andalucia", primerLimite, "12450"],
      [2022, "andalucia", primerLimite, "13000"],
      [2022, "aragon", primerLimite, "12450"],
      [2023, "aragon", primerLimite, "13072.5"],
      [2023, "canarias", primerLimite, "13010"],
      [2023, "cantabria", primerTipo, "0.095"],
      [2024, "asturias", primerTipo, "0.1"],
      [2025, "asturias", primerTipo, "0.09"],
      [2025, "canarias", primerLimite, "13748"],
    ])
  })

  it("hereda del Estado los mínimos que la comunidad no sustituye", () => {
    comprobar([
      [2012, "madrid", general, "5151"],
      [2012, "madrid", tercerHijo, "4039.2"],
      [2015, "madrid", general, "5550"],
      [2015, "madrid", tercerHijo, "4400"],
      // La deflactación de 2022 no nombra al tercer hijo: sigue el de 2015.
      [2022, "madrid", general, "5777.55"],
      [2022, "madrid", tercerHijo, "4400"],
      [2015, "illes-balears", general, "5550"],
      [2025, "illes-balears", mayor65, "1820"],
    ])
    const { ascendiente, contribuyente, descendiente } = parametros(
      2025,
      "la-rioja"
    ).minimosAutonomicos.discapacidad
    expect(descendiente.grado33Hasta65.toString()).toBe("3300")
    expect(descendiente.grado65OMas.toString()).toBe("9900")
    expect(descendiente.gastosAsistencia.toString()).toBe("3000")
    expect(contribuyente.grado33Hasta65.toString()).toBe("3000")
    expect(ascendiente.grado65OMas.toString()).toBe("9000")
  })

  it("vuelve al mínimo estatal cuando la ley autonómica deja de aplicarse", () => {
    comprobar([
      [2013, "cantabria", primerHijo, "1836"],
      [2014, "cantabria", primerHijo, "2000"],
      [2015, "cantabria", primerHijo, "2400"],
      [2014, "castilla-la-mancha", primerHijo, "1927.8"],
      [2015, "castilla-la-mancha", primerHijo, "2400"],
    ])
  })

  it("distingue lo heredado del Estado de lo que fija la comunidad", () => {
    const iguales = (anio: AnioFiscal, comunidad: ComunidadAutonoma) => {
      const p = parametros(anio, comunidad)
      return [p.minimoAutonomicoIgualEstatal, p.escalaAutonomicaIgualEstatal]
    }
    // Hasta 2015 el caso simulado usa la escala supletoria del art. 65.
    expect(iguales(2015, "simulada-estatal")).toEqual([true, false])
    expect(iguales(2016, "simulada-estatal")).toEqual([true, true])
    expect(iguales(2026, "simulada-estatal")).toEqual([true, true])
    // La escala de Ceuta coincide con la estatal de 2016, pero es otra norma.
    expect(iguales(2016, "ceuta")).toEqual([true, false])
    expect(iguales(2014, "cantabria")).toEqual([false, false])
    expect(iguales(2024, "asturias")).toEqual([true, false])
    expect(iguales(2025, "asturias")).toEqual([false, false])
  })

  it("aplica a quien fallece la norma de ese día", () => {
    comprobar([
      [
        2015,
        "illes-balears",
        ultimoTipo,
        "0.215",
        { fallecimiento: "2015-12-30" },
      ],
      [2015, "illes-balears", ultimoTipo, "0.25"],
      [
        2022,
        "comunitat-valenciana",
        primerTipo,
        "0.1",
        { fallecimiento: "2022-10-27" },
      ],
      [
        2022,
        "comunitat-valenciana",
        general,
        "5550",
        { fallecimiento: "2022-10-27" },
      ],
      [
        2022,
        "comunitat-valenciana",
        primerTipo,
        "0.09",
        { fallecimiento: "2022-10-28" },
      ],
      [2022, "comunitat-valenciana", general, "6105"],
      [
        2023,
        "extremadura",
        primerTipo,
        "0.095",
        { fallecimiento: "2023-09-14" },
      ],
      [2023, "extremadura", primerTipo, "0.08"],
      [
        2023,
        "illes-balears",
        segundoHijo,
        "2700",
        { fallecimiento: "2023-11-25" },
      ],
      [2023, "illes-balears", segundoHijo, "2970"],
      // Comunitat Valenciana 2012: el DL 1/2012 rige desde su publicación, el
      // 10-01; Asturias 2025: la Ley 3/2025, desde el 03-12, en escala y mínimos.
      [
        2012,
        "comunitat-valenciana",
        primerTipo,
        "0.119",
        { fallecimiento: "2012-01-09" },
      ],
      [
        2012,
        "comunitat-valenciana",
        primerTipo,
        "0.12",
        { fallecimiento: "2012-01-10" },
      ],
      [2025, "asturias", primerTipo, "0.1", { fallecimiento: "2025-12-02" }],
      [2025, "asturias", general, "5550", { fallecimiento: "2025-12-02" }],
      [2025, "asturias", primerTipo, "0.09", { fallecimiento: "2025-12-03" }],
      [2025, "asturias", general, "6105", { fallecimiento: "2025-12-03" }],
      [2025, "asturias", primerTipo, "0.09"],
      [2025, "asturias", general, "6105"],
    ])
    // 34.733,36 € en 175.000,20 €, la que acumulan los tramos: no hay salto.
    for (const fallecimiento of ["2012-01-10", "2012-12-30", "2012-12-31"])
      expect(
        parametros(2012, "comunitat-valenciana", { fallecimiento })
          .escalaAutonomica.tramos[5],
        fallecimiento
      ).toHaveLength(2)
  })

  it("Galicia 2014-2015: tipo único con bases generales de hasta 17.707,20 €", () => {
    comprobar([
      [2013, "galicia", primerTipo, "0.12", { general: 12000 }],
      [2014, "galicia", primerTipo, "0.115", { general: "17707.20" }],
      [2014, "galicia", primerTipo, "0.12", { general: "17707.21" }],
      [2015, "galicia", primerTipo, "0.115", { general: "17707.20" }],
      [2015, "galicia", primerTipo, "0.12", { general: "17707.21" }],
      [2016, "galicia", primerTipo, "0.095", { general: 12000 }],
    ])
  })

  // Artículo único del DL 4/2022. En 60.000 € rige la cuota acumulada sin redondear;
  // la tabla oficial parte de 4.142,62 € y da 8.625,8332.
  it("Murcia 2022: 8.716,67 € más el 22,70 % del exceso solo por encima de 60.000 €", () => {
    const cuota =
      (base: Decimal.Value): Lectura =>
      (p) =>
        calcularCuotaPorEscala({
          base: new Decimal(base),
          tramos: p.escalaAutonomica.tramos,
        })
    comprobar([
      [2022, "murcia", cuota(60000), "8625.84147"],
      [2022, "murcia", cuota("60000.01"), "8716.67227"],
    ])
  })

  // Art. 88.b Ley 5/2020 y FJ 3 D de la STC 186/2021.
  it("Cataluña 2020-2021: 6.105 € con bases que suman hasta 12.450 € en los devengos que conserva la STC 186/2021", () => {
    comprobar([
      [2020, "catalunya", general, "6105", { general: 12000, ahorro: 450 }],
      [
        2020,
        "catalunya",
        general,
        "5550",
        { general: 12000, ahorro: "450.01" },
      ],
      [2020, "catalunya", general, "5550"],
      [2021, "catalunya", general, "5550", { general: 12000, ahorro: 0 }],
      [
        2021,
        "catalunya",
        general,
        "6105",
        { general: 12000, ahorro: 0, fallecimiento: "2021-11-24" },
      ],
      [
        2021,
        "catalunya",
        general,
        "5550",
        { general: 12000, ahorro: 0, fallecimiento: "2021-11-25" },
      ],
    ])
  })

  it("nombra la escala y cita su página como la liquidación las muestra", () => {
    const cita = (
      anio: AnioFiscal,
      comunidad: ComunidadAutonoma,
      opciones?: Opciones
    ) => {
      const { fuente, nombre } = parametros(
        anio,
        comunidad,
        opciones
      ).escalaAutonomica
      return [nombre, fuente.titulo, fuente.referencia.split("/").at(-1)]
    }
    expect(cita(2014, "simulada-estatal")).toEqual([
      "Simulada estatal / art. 65 LIRPF 2014",
      "AEAT Manual práctico Renta 2014. Gravamen autonómico de la base liquidable general",
      "Manual_Renta_2014_es_es.pdf",
    ])
    expect(cita(2015, "galicia", { general: 17000 })[0]).toBe(
      "Galicia - base liquidable general hasta 17707,20"
    )
    expect(cita(2020, "simulada-estatal")).toEqual([
      "Simulada estatal",
      "AEAT Manual práctico de Renta 2020. Gravamen estatal de la base liquidable general",
      "gravamen-estatal.html",
    ])
    expect(
      cita(2022, "comunitat-valenciana", { fallecimiento: "2022-10-27" })
    ).toEqual([
      "Comunitat Valenciana - fallecido antes del 28/10/2022",
      "AEAT Manual práctico de Renta 2022. Comunitat Valenciana. Escala para fallecidos antes del 28/10/2022",
      "comunitat-valenciana.html",
    ])
    expect(cita(2023, "extremadura")).toEqual([
      "Extremadura",
      "AEAT Manual práctico de Renta 2023. Gravamen autonómico de la base liquidable general",
      "gravamen-autonomico.html",
    ])
    expect(cita(2025, "madrid")).toEqual([
      "Comunidad de Madrid",
      "AEAT Modelo 100 IRPF 2025: cuota íntegra autonómica",
      "8_4_3_2-cuota-integra-autonomica.html",
    ])
  })

  it("no supone el 31 de diciembre si la fecha de fallecimiento es inválida", () => {
    for (const [anio, comunidadAutonoma] of [
      [2020, "catalunya"],
      [2025, "madrid"],
    ] as const)
      expect(
        obtener({
          anio,
          comunidadAutonoma,
          // @effect-diagnostics-next-line effect/globalDate:off
          fechaFallecimiento: new Date("sin fecha"),
        })
      ).toMatchObject({ _tag: "FechaFallecimientoInvalida" })
  })

  it("reserva 2026 al caso técnico con comunidad simulada estatal", () => {
    expect(
      obtener({
        anio: 2026,
        comunidadAutonoma: "madrid",
      })
    ).toMatchObject({
      _tag: "ComunidadAutonomaNoSoportada",
      motivo: expect.stringContaining("caso técnico"),
    })
  })

  it("se aparta del catálogo solo en los límites de Canarias 2015-2021", () => {
    comprobar([
      [2015, "canarias", limite(1), "17707.2"],
      [2020, "canarias", limite(2), "33007.2"],
      [2020, "canarias", limite(3), "53407.2"],
      [2020, "canarias", limite(4), "90000"],
      [2021, "canarias", limite(5), "120000", { fallecimiento: "2021-12-31" }],
      [2022, "canarias", limite(1), "18468", { fallecimiento: "2022-01-01" }],
    ])
  })

  it("lee cada cuantía del catálogo en su sitio", () => {
    // Art. 63 LIRPF más el gravamen complementario de la DA 35.ª.
    expect(
      parametros(2012, "madrid").escalaEstatalGeneral.map(([hasta, tipo]) => [
        hasta.toString(),
        tipo.toString(),
      ])
    ).toEqual([
      ["17707.2", "0.1275"],
      ["33007.2", "0.16"],
      ["53407.2", "0.215"],
      ["120000.2", "0.255"],
      ["175000.2", "0.275"],
      ["300000.2", "0.295"],
      ["Infinity", "0.305"],
    ])
    const { ascendientes, contribuyente, descendientes } = parametros(
      2025,
      "asturias"
    ).minimosAutonomicos
    expect(
      [contribuyente, descendientes, ascendientes].map((grupo) =>
        Object.values(grupo).map(String)
      )
    ).toEqual([
      ["6105", "1265", "1540"],
      ["2640", "2970", "4400", "4950", "3080"],
      ["1265", "1540"],
    ])
  })
})

describe("lo que la liquidación legacy no sabe leer del catálogo", () => {
  const conAnclaje = (regla: string, anclaje: object) => ({
    ...datosTarifasMinimos,
    reglas: datosTarifasMinimos.reglas.map((r) =>
      "segmentos" in r && r.id.includes(regla)
        ? { ...r, segmentos: r.segmentos.map((s) => ({ ...s, anclaje })) }
        : r
    ),
  })
  const adiciones = datosTarifasMinimos.aplicaciones
    .filter((a) => a.componente === "minimos" && a.gravamen === "estatal")
    .map((a) => ({ ...a, id: `${a.id}~`, funcion: "adicion" }))

  const conAdiciones = {
    ...datosTarifasMinimos,
    aplicaciones: [...datosTarifasMinimos.aplicaciones, ...adiciones],
  }
  const ilegible = { _tag: "Indeterminado", literal: "1.120.50", motivo: "" }
  const salto = { _tag: "Publicado", valor: "1000", literal: "1.000" }

  for (const [defecto, anio, entrada] of [
    ["Anclaje indeterminado", 2025, conAnclaje("", ilegible)],
    ["Mínimos con adiciones", 2025, conAdiciones],
    ["Salto legal en una suma", 2013, conAnclaje("datrigesimaquinta", salto)],
  ] as const)
    it.effect(`se detiene: ${defecto}`, () =>
      Effect.gen(function* () {
        const madrid = { anio, comunidadAutonoma: "madrid" } as const
        const causa = yield* consultar(madrid).pipe(
          Effect.provide(CatalogoNormativo.layerDesde(entrada)),
          Effect.sandbox,
          Effect.flip
        )
        expect(Cause.pretty(causa)).toContain(defecto)
      })
    )
})
