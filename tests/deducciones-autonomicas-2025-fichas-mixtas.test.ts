// @effect-diagnostics effect/strictEffectProvide:off
import { Effect } from "effect"
import { describe, expect, it } from "@effect/vitest"

import type { Residencia } from "../lib/catalogo/esquema"
import { CatalogoNormativo } from "../lib/catalogo/catalogo-normativo"
import {
  discapacidad33a64,
  sinDiscapacidad,
  type DiscapacidadFiscal,
} from "../lib/dominio/irpf/caso-fiscal-anual"
import {
  type EntradaDeduccionesAutonomicas2025,
  evaluarDeduccionesAutonomicas2025,
  type PersonaSolicitud2025,
  type SolicitudDeduccionAutonomica2025,
} from "../lib/dominio/irpf/deducciones-autonomicas-2025"
import {
  type HechosCorte1,
  liquidarCorte1,
} from "../lib/dominio/irpf/liquidar-corte1"
import { DEVENGO_ORDINARIO } from "../lib/dominio/irpf/trabajo/traza-normativa"

const discapacidad65: DiscapacidadFiscal = { _tag: "Discapacidad65OMas" }

/** Evalúa una sola solicitud con hechos neutros que cada caso cambia. */
const evaluar = (
  residencia: Residencia,
  solicitud: SolicitudDeduccionAutonomica2025,
  hechos: Partial<Omit<EntradaDeduccionesAutonomicas2025, "solicitudes">> = {}
) =>
  evaluarDeduccionesAutonomicas2025({
    ejercicio: 2025,
    residencia,
    baseImponibleGeneralCentimos: 2_000_000,
    baseImponibleAhorroCentimos: 0,
    cuotaIntegraAutonomicaCentimos: 10_000_000,
    edadContribuyente: 40,
    discapacidadContribuyente: sinDiscapacidad,
    minimoPersonalFamiliarAutonomicoCentimos: 0,
    minimoPersonalFamiliarEstatalCentimos: 0,
    baseLiquidableGeneralYAhorroCentimos: 2_000_000,
    ...hechos,
    solicitudes: [solicitud],
  })

/** Derecho en céntimos de la única deducción, o el motivo del rechazo. */
const derecho = (...args: Parameters<typeof evaluar>) => {
  const r = evaluar(...args)
  return r._tag === "Calculadas" ? r.deducciones[0]!.derechoCentimos : r.motivo
}

const bi = (centimos: number) => ({
  baseImponibleGeneralCentimos: centimos,
})

const hijos = (...ordenes: ReadonlyArray<number>) =>
  ordenes.map((orden) => ({ orden }))

/** Evalúa varias solicitudes juntas: los derechos de cada una, o el motivo del rechazo. */
const varias = (
  residencia: Residencia,
  solicitudes: ReadonlyArray<SolicitudDeduccionAutonomica2025>,
  hechos: Partial<Omit<EntradaDeduccionesAutonomicas2025, "solicitudes">> = {}
) => {
  const r = evaluarDeduccionesAutonomicas2025({
    ejercicio: 2025,
    residencia,
    baseImponibleGeneralCentimos: 2_000_000,
    baseImponibleAhorroCentimos: 0,
    cuotaIntegraAutonomicaCentimos: 10_000_000,
    minimoPersonalFamiliarAutonomicoCentimos: 0,
    minimoPersonalFamiliarEstatalCentimos: 0,
    baseLiquidableGeneralYAhorroCentimos: 2_000_000,
    ...hechos,
    solicitudes,
  })
  return r._tag === "Calculadas"
    ? r.deducciones.map((d) => d.derechoCentimos)
    : r.motivo
}
describe("fichas mixtas de 2025 con regla propia", () => {
  it("Andalucía nacimiento: 200 € por hijo, 400 € en municipio pequeño y 200 € más en parto múltiple", () => {
    const codigo = "andalucia_nacimiento_adopcion_acogimiento_menores"
    expect(derecho("andalucia", { codigo }, bi(9_000_000))).toBe(20_000n)
    expect(
      derecho("andalucia", {
        codigo,
        unidades: 2,
        titularesConDerecho: 2,
        modalidad: { municipioCualificado: true, partoMultiple: true },
      })
    ).toBe(60_000n)
    expect(
      derecho("andalucia", { codigo, modalidad: { partoMultiple: true } })
    ).toBe("ParametrosInvalidos")
  })

  it("Andalucía inversión: 20 % hasta 4.000 € o 50 % hasta 12.000 € si es universitaria", () => {
    const codigo = "andalucia_inversion_acciones_participaciones_mercantiles"
    expect(derecho("andalucia", { codigo, baseCentimos: 100_000 })).toBe(
      20_000n
    )
    expect(derecho("andalucia", { codigo, baseCentimos: 2_100_000 })).toBe(
      400_000n
    )
    expect(
      derecho("andalucia", {
        codigo,
        baseCentimos: 2_500_000,
        modalidad: { colectivoCualificado: true },
      })
    ).toBe(1_200_000n)
  })

  it("donativos de Aragón y Galicia: porcentaje del donativo hasta el 10 % de la cuota íntegra", () => {
    const cuota = { cuotaIntegraAutonomicaCentimos: 100_000 }
    const aragon = (base: number) =>
      derecho(
        "aragon",
        { codigo: "aragon_donaciones_ecologicas_idi", baseCentimos: base },
        cuota
      )
    expect([aragon(30_000), aragon(50_000), aragon(80_000)]).toEqual([
      6_000n,
      10_000n,
      10_000n,
    ])
    const galicia = (base: number) =>
      derecho(
        "galicia",
        { codigo: "galicia_donaciones_idi", baseCentimos: base },
        cuota
      )
    expect([galicia(20_000), galicia(40_000), galicia(100_000)]).toEqual([
      5_000n,
      10_000n,
      10_000n,
    ])
  })

  it("Aragón libros: límite por descendiente según la BI, beca restada tras el límite y sin compensar entre hijos", () => {
    const codigo = "aragon_libros_texto_material_escolar"
    const libros = (
      b: number,
      personas: NonNullable<SolicitudDeduccionAutonomica2025["personas"]>,
      extra: Partial<SolicitudDeduccionAutonomica2025> = {}
    ) => derecho("aragon", { codigo, personas, ...extra }, bi(b))
    const gasto100 = [{ gastoCentimos: 10_000 }]
    expect(
      libros(650_000, [{ gastoCentimos: 10_000, ayudasCentimos: 2_000 }])
    ).toBe(3_000n)
    expect(libros(650_001, gasto100)).toBe(3_750n)
    expect(libros(1_000_000, gasto100)).toBe(3_750n)
    expect(libros(1_000_001, gasto100)).toBe(2_500n)
    expect(libros(1_250_001, gasto100)).toBe(0n)
    const numerosaRural = {
      modalidad: {
        categoriaFamiliaNumerosa: "general",
        municipioCualificado: true,
      },
    } as const
    expect(libros(3_000_000, gasto100, numerosaRural)).toBe(9_000n)
    expect(libros(3_000_001, gasto100, numerosaRural)).toBe(0n)
    // Consorcio conyugal: el gasto de 60 € se atribuye por mitades antes del límite.
    expect(
      libros(600_000, [{ gastoCentimos: 6_000 }], { titularesConDerecho: 2 })
    ).toBe(3_000n)
    expect(
      libros(600_000, [{ gastoCentimos: 10_000 }, { gastoCentimos: 1_000 }])
    ).toBe(6_000n)
    expect(libros(600_000, [])).toBe("ParametrosInvalidos")
  })

  it("Asturias familia numerosa: 1.000 o 2.000 € entre los titulares; la equiparada solo con BI hasta 35.000 €", () => {
    const codigo = "asturias_familias_numerosas"
    expect(
      derecho(
        "asturias",
        {
          codigo,
          titularesConDerecho: 2,
          modalidad: { categoriaFamiliaNumerosa: "especial" },
        },
        bi(8_000_000)
      )
    ).toBe(100_000n)
    const equiparada = {
      codigo,
      titularesConDerecho: 2,
      modalidad: { colectivoCualificado: true },
    }
    expect(derecho("asturias", equiparada, bi(3_500_000))).toBe(50_000n)
    expect(derecho("asturias", equiparada, bi(3_500_001))).toBe(0n)
    expect(
      derecho(
        "asturias",
        { codigo, modalidad: { categoriaFamiliaNumerosa: "general" } },
        bi(3_500_001)
      )
    ).toBe(100_000n)
    expect(derecho("asturias", { codigo })).toBe("ParametrosInvalidos")
  })

  it("Asturias acogimiento: 0 € hasta 90 días, 250 € hasta 182 y 500 € desde 183", () => {
    const codigo = "asturias_acogimiento_familiar_menores"
    const acogido = (dias: number, titularesConDerecho = 1) =>
      derecho("asturias", { codigo, titularesConDerecho, personas: [{ dias }] })
    expect([
      acogido(90),
      acogido(91),
      acogido(182, 2),
      acogido(183, 2),
    ]).toEqual([0n, 25_000n, 12_500n, 25_000n])
  })

  it("Balears libros: 220 € o 350 € por hijo, con el límite de BI de cada familia y la fecha de devengo", () => {
    const codigo = "balears_libros_texto"
    const libro = { codigo, personas: [{ gastoCentimos: 40_000 }] }
    expect(derecho("illes-balears", libro, bi(3_300_000))).toBe(22_000n)
    expect(derecho("illes-balears", libro, bi(3_300_001))).toBe(0n)
    expect(
      derecho(
        "illes-balears",
        {
          codigo,
          titularesConDerecho: 2,
          personas: [{ gastoCentimos: 30_000 }],
        },
        { edadContribuyente: 29 }
      )
    ).toBe(15_000n)
    // Con dos padres y gasto por encima del límite, el Manual se contradice sobre el reparto del límite.
    expect(
      derecho(
        "illes-balears",
        { ...libro, titularesConDerecho: 2 },
        { edadContribuyente: 29 }
      )
    ).toBe("RequiereAcreditacionManual2025")
    const general = {
      ...libro,
      modalidad: { categoriaFamiliaNumerosa: "general" },
    } as const
    expect(derecho("illes-balears", general, bi(3_960_000))).toBe(35_000n)
    expect(derecho("illes-balears", general, bi(3_960_001))).toBe(0n)
    const especial = {
      ...libro,
      modalidad: { categoriaFamiliaNumerosa: "especial" },
    } as const
    expect(derecho("illes-balears", especial, bi(4_290_000))).toBe(35_000n)
    expect(
      derecho("illes-balears", especial, {
        ...bi(4_000_000),
        fechaDevengo: "2025-07-24",
      })
    ).toBe(0n)
    expect(
      derecho("illes-balears", especial, {
        ...bi(4_000_000),
        fechaDevengo: "2025-07-25",
      })
    ).toBe(35_000n)
    expect(
      derecho(
        "illes-balears",
        { ...libro, modalidad: { colectivoCualificado: true } },
        bi(3_500_000)
      )
    ).toBe("RequiereAcreditacionManual2025")
  })

  it("Balears discapacidad: 88 € física o sensorial del 33 al 64 %, 165 € desde el 65 % o psíquica", () => {
    const codigo =
      "balears_declarantes_discapacidad_o_descendientes_discapacidad"
    const fisica33 = {
      codigo,
      personas: [{ discapacidad: discapacidad33a64() }],
    }
    expect(derecho("illes-balears", fisica33, bi(3_300_000))).toBe(8_800n)
    expect(derecho("illes-balears", fisica33, bi(3_300_001))).toBe(0n)
    expect(
      derecho("illes-balears", {
        codigo,
        personas: [
          { discapacidad: discapacidad65 },
          { discapacidad: discapacidad33a64(), discapacidadPsiquica: true },
        ],
      })
    ).toBe(33_000n)
    expect(
      derecho("illes-balears", {
        codigo,
        personas: [{ discapacidad: sinDiscapacidad }],
      })
    ).toBe("ParametrosInvalidos")
  })

  it("Canarias nacimiento: importe por orden, complemento por discapacidad y BI hasta 46.455 €", () => {
    const codigo = "canarias_nacimiento_adopcion_hijos"
    expect(
      derecho("canarias", { codigo, personas: hijos(1) }, bi(4_645_500))
    ).toBe(26_500n)
    expect(
      derecho("canarias", { codigo, personas: hijos(1) }, bi(4_645_501))
    ).toBe(0n)
    expect(derecho("canarias", { codigo, personas: hijos(5) })).toBe(92_800n)
    expect(
      derecho("canarias", {
        codigo,
        titularesConDerecho: 2,
        personas: [{ orden: 2, discapacidad: discapacidad65 }],
      })
    ).toBe(43_250n)
    expect(
      derecho("canarias", {
        codigo,
        personas: [{ orden: 3, discapacidad: discapacidad65 }],
      })
    ).toBe("RequiereAcreditacionManual2025")
    expect(
      derecho("canarias", { codigo, unidades: 2, personas: hijos(1) })
    ).toBe("ParametrosInvalidos")
    expect(derecho("canarias", { codigo, personas: [{}] })).toBe(
      "ParametrosInvalidos"
    )
  })

  it("Canarias donativos: 20 % hasta 150 € y 15 % o 17,5 % del resto, con base de hasta el 10 % de la base liquidable", () => {
    const codigo = "canarias_donaciones_entidades_sin_animo_lucro"
    const liquidable = (centimos: number) => ({
      baseLiquidableGeneralYAhorroCentimos: centimos,
    })
    expect(
      derecho(
        "canarias",
        { codigo, baseCentimos: 15_000 },
        liquidable(1_000_000)
      )
    ).toBe(3_000n)
    expect(
      derecho(
        "canarias",
        { codigo, baseCentimos: 35_000 },
        liquidable(1_000_000)
      )
    ).toBe(6_000n)
    expect(
      derecho(
        "canarias",
        {
          codigo,
          baseCentimos: 35_000,
          modalidad: { colectivoCualificado: true },
        },
        liquidable(1_000_000)
      )
    ).toBe(6_500n)
    expect(
      derecho("canarias", { codigo, baseCentimos: 35_000 }, liquidable(200_000))
    ).toBe(3_750n)
  })

  it("Canarias enfermedad: 12 % hasta 500 € (600 € desde 65 años) o 150 € con BI mayor de 46.455 €", () => {
    const codigo = "canarias_gasto_enfermedad"
    const gasto = { codigo, baseCentimos: 500_000 }
    expect(derecho("canarias", gasto, bi(4_645_500))).toBe(50_000n)
    expect(derecho("canarias", gasto, bi(4_645_501))).toBe(15_000n)
    expect(
      derecho("canarias", gasto, { ...bi(4_645_500), edadContribuyente: 66 })
    ).toBe(60_000n)
    expect(derecho("canarias", { codigo, baseCentimos: 90_000 })).toBe(10_800n)
  })

  it("Cantabria: bases liquidables menos el mínimo autonómico por debajo de 22.946 € (enfermedad) y 31.485 € (monoparental)", () => {
    const renta = (centimos: number) => ({
      baseLiquidableGeneralYAhorroCentimos: centimos + 500_000,
      minimoPersonalFamiliarAutonomicoCentimos: 500_000,
    })
    const enfermedad = {
      codigo: "cantabria_gastos_enfermedad",
      baseCentimos: 600_000,
    }
    expect(derecho("cantabria", enfermedad, renta(2_294_599))).toBe(50_000n)
    expect(derecho("cantabria", enfermedad, renta(2_294_600))).toBe(0n)
    expect(
      derecho("cantabria", enfermedad, {
        ...renta(2_000_000),
        discapacidadContribuyente: discapacidad65,
      })
    ).toBe(60_000n)
    expect(
      derecho(
        "cantabria",
        { ...enfermedad, baseCentimos: 50_000 },
        renta(2_000_000)
      )
    ).toBe(5_000n)
    const monoparental = { codigo: "cantabria_familias_monoparentales" }
    expect(derecho("cantabria", monoparental, renta(3_148_499))).toBe(20_000n)
    expect(derecho("cantabria", monoparental, renta(3_148_500))).toBe(0n)
  })

  it("Castilla-La Mancha nacimiento: 100 € por parto simple, 500 € por gemelos y 900 € por trillizos", () => {
    const codigo = "clm_nacimiento_adopcion_hijos"
    const gemelos = {
      codigo,
      unidades: 2,
      titularesConDerecho: 2,
      modalidad: { partoMultiple: true },
    }
    expect(derecho("castilla-la-mancha", gemelos, bi(2_700_000))).toBe(25_000n)
    expect(derecho("castilla-la-mancha", gemelos, bi(2_700_001))).toBe(0n)
    expect(derecho("castilla-la-mancha", { codigo, unidades: 2 })).toBe(20_000n)
    expect(
      derecho("castilla-la-mancha", {
        codigo,
        unidades: 3,
        modalidad: { partoMultiple: true },
      })
    ).toBe(90_000n)
  })

  it("Castilla-La Mancha monoparental: 200 € con BI hasta 27.000 € e incompatible con su alquiler", () => {
    const codigo = "clm_familia_monoparental"
    expect(derecho("castilla-la-mancha", { codigo }, bi(2_700_000))).toBe(
      20_000n
    )
    expect(derecho("castilla-la-mancha", { codigo }, bi(2_700_001))).toBe(0n)
    const ambas = evaluarDeduccionesAutonomicas2025({
      ejercicio: 2025,
      residencia: "castilla-la-mancha",
      baseImponibleGeneralCentimos: 2_000_000,
      baseImponibleAhorroCentimos: 0,
      cuotaIntegraAutonomicaCentimos: 1_000_000,
      solicitudes: [
        { codigo },
        {
          codigo: "clm_arrendamiento_familias_monoparentales",
          baseCentimos: 300_000,
        },
      ],
    })
    expect(ambas._tag === "Rechazadas" && ambas.motivo).toBe(
      "IncompatibilidadMutua"
    )
  })

  it("Castilla y León nacimiento: escala por orden, medio rural y el doble con discapacidad", () => {
    const codigo = "cyl_nacimiento_adopcion_hijos"
    expect(
      derecho("castilla-y-leon", { codigo, personas: hijos(1) }, bi(9_000_000))
    ).toBe(101_000n)
    expect(
      derecho("castilla-y-leon", {
        codigo,
        titularesConDerecho: 2,
        modalidad: { municipioCualificado: true },
        personas: [{ orden: 2, discapacidad: discapacidad33a64() }],
      })
    ).toBe(207_000n)
    expect(
      derecho("castilla-y-leon", {
        codigo,
        titularesConDerecho: 2,
        personas: hijos(2),
      })
    ).toBe(73_750n)
  })

  it("Castilla y León discapacidad: 300 o 656 € según edad y grado; si los dos mínimos discrepan en el límite, se declara", () => {
    const codigo = "cyl_contribuyentes_discapacidad"
    const caso = (
      edadContribuyente: number,
      discapacidadContribuyente: DiscapacidadFiscal
    ) => ({
      ...bi(2_440_000),
      edadContribuyente,
      discapacidadContribuyente,
      minimoPersonalFamiliarAutonomicoCentimos: 550_000,
      minimoPersonalFamiliarEstatalCentimos: 550_000,
    })
    expect(
      derecho("castilla-y-leon", { codigo }, caso(65, discapacidad65))
    ).toBe(65_600n)
    expect(
      derecho("castilla-y-leon", { codigo }, caso(64, discapacidad65))
    ).toBe(30_000n)
    expect(
      derecho("castilla-y-leon", { codigo }, caso(65, discapacidad33a64()))
    ).toBe(30_000n)
    expect(
      derecho("castilla-y-leon", { codigo }, caso(64, discapacidad33a64()))
    ).toBe(0n)
    expect(
      derecho(
        "castilla-y-leon",
        { codigo },
        { ...caso(65, discapacidad65), ...bi(2_440_001) }
      )
    ).toBe(0n)
    expect(
      derecho(
        "castilla-y-leon",
        { codigo },
        {
          ...caso(65, discapacidad65),
          ...bi(2_450_000),
          minimoPersonalFamiliarAutonomicoCentimos: 565_000,
        }
      )
    ).toBe("RequiereAcreditacionManual2025")
  })

  it("Cataluña nacimiento: 150 € por hijo y progenitor, 300 € con título de familia monoparental", () => {
    const codigo = "cataluna_nacimiento_adopcion_acogimiento"
    expect(derecho("catalunya", { codigo, titularesConDerecho: 2 })).toBe(
      15_000n
    )
    expect(
      derecho("catalunya", {
        codigo,
        unidades: 2,
        modalidad: { colectivoCualificado: true },
      })
    ).toBe(60_000n)
  })

  it("Cataluña donativos I+D+i: 30 % hasta el 10 % de la cuota y lo que no cubra la deducción estatal", () => {
    const codigo = "cataluna_donativos_idi"
    const donativo = (base: number, estatal: number, cuota: number) =>
      derecho(
        "catalunya",
        {
          codigo,
          baseCentimos: base,
          deduccionEstatalMismaBaseCentimos: estatal,
        },
        { cuotaIntegraAutonomicaCentimos: cuota }
      )
    expect(donativo(10_000, 8_000, 100_000)).toBe(2_000n)
    expect(donativo(50_000, 10_000, 60_000)).toBe(6_000n)
    expect(donativo(20_000, 0, 100_000)).toBe(6_000n)
    expect(donativo(20_000, 20_000, 100_000)).toBe(0n)
    expect(derecho("catalunya", { codigo, baseCentimos: 20_000 })).toBe(
      "RequiereAcreditacionManual2025"
    )
  })

  it("Extremadura viudos y material escolar: límite de 19.000 €, 28.000 € en municipio pequeño y sin límite con familia numerosa", () => {
    const viudos = { codigo: "extremadura_contribuyentes_viudos" }
    expect(derecho("extremadura", viudos, bi(1_900_000))).toBe(10_000n)
    expect(derecho("extremadura", viudos, bi(1_900_001))).toBe(0n)
    expect(
      derecho(
        "extremadura",
        { ...viudos, modalidad: { conDescendientes: true } },
        bi(1_000_000)
      )
    ).toBe(20_000n)
    const rural = { ...viudos, modalidad: { municipioCualificado: true } }
    expect(derecho("extremadura", rural, bi(2_800_000))).toBe(10_000n)
    expect(derecho("extremadura", rural, bi(2_800_001))).toBe(
      "RequiereAcreditacionManual2025"
    )
    expect(
      derecho(
        "extremadura",
        {
          ...viudos,
          modalidad: {
            municipioCualificado: true,
            categoriaFamiliaNumerosa: "general",
            conDescendientes: true,
          },
        },
        bi(6_000_000)
      )
    ).toBe(20_000n)
    const material = { codigo: "extremadura_material_escolar" }
    expect(
      derecho(
        "extremadura",
        { ...material, titularesConDerecho: 2 },
        bi(1_900_000)
      )
    ).toBe(750n)
    expect(
      derecho(
        "extremadura",
        { ...material, modalidad: { municipioCualificado: true } },
        bi(2_800_000)
      )
    ).toBe(1_500n)
    expect(
      derecho(
        "extremadura",
        {
          ...material,
          unidades: 2,
          titularesConDerecho: 2,
          modalidad: {
            municipioCualificado: true,
            categoriaFamiliaNumerosa: "general",
          },
        },
        bi(5_000_000)
      )
    ).toBe(1_500n)
  })

  it("Extremadura viudos es incompatible con trabajo dependiente", () => {
    const r = evaluarDeduccionesAutonomicas2025({
      ejercicio: 2025,
      residencia: "extremadura",
      baseImponibleGeneralCentimos: 1_000_000,
      baseImponibleAhorroCentimos: 0,
      cuotaIntegraAutonomicaCentimos: 1_000_000,
      solicitudes: [
        { codigo: "extremadura_contribuyentes_viudos" },
        { codigo: "extremadura_trabajo_dependiente" },
      ],
    })
    expect(r._tag === "Rechazadas" && r.motivo).toBe("IncompatibilidadMutua")
  })

  it("Galicia nacimiento: escala con BI menos mínimo autonómico, doble con discapacidad y 20 % en municipio pequeño", () => {
    const codigo = "galicia_nacimiento_adopcion_hijos"
    const renta = (centimos: number) => ({
      ...bi(centimos + 1_000_000),
      minimoPersonalFamiliarAutonomicoCentimos: 1_000_000,
    })
    const segundo = {
      codigo,
      titularesConDerecho: 2,
      modalidad: { municipioCualificado: true },
      personas: [{ orden: 2, discapacidad: discapacidad33a64() }],
    }
    expect(derecho("galicia", segundo, renta(2_200_000))).toBe(144_000n)
    expect(derecho("galicia", segundo, renta(2_200_001))).toBe(36_000n)
    expect(
      derecho(
        "galicia",
        { codigo, modalidad: { partoMultiple: true }, personas: hijos(1, 2) },
        renta(4_000_000)
      )
    ).toBe(72_000n)
  })

  it("Madrid familia numerosa: 50 % o 100 % de la cuota íntegra con tope, si la unidad familiar no pasa de 30.930 € por miembro", () => {
    const codigo = "madrid_condicion_familia_numerosa"
    const general = (resto: number, cuota = 1_400_000) =>
      derecho(
        "madrid",
        {
          codigo,
          modalidad: {
            categoriaFamiliaNumerosa: "general",
            unidadFamiliar: {
              miembros: 5,
              basesImponiblesRestoCentimos: resto,
            },
          },
        },
        { ...bi(5_000_000), cuotaIntegraAutonomicaCentimos: cuota }
      )
    expect(general(10_465_000)).toBe(618_600n)
    expect(general(10_465_001)).toBe(0n)
    expect(general(0, 400_000)).toBe(200_000n)
    expect(
      derecho(
        "madrid",
        {
          codigo,
          modalidad: {
            categoriaFamiliaNumerosa: "especial",
            unidadFamiliar: {
              miembros: 7,
              basesImponiblesRestoCentimos: 5_000_000,
            },
          },
        },
        { ...bi(5_000_000), cuotaIntegraAutonomicaCentimos: 1_400_000 }
      )
    ).toBe(1_237_200n)
    expect(
      derecho("madrid", {
        codigo,
        modalidad: { categoriaFamiliaNumerosa: "general" },
      })
    ).toBe("RequiereAcreditacionManual2025")
  })

  it("Murcia: nacimiento por orden con BI hasta 30.000 € y discapacidad propia con BI hasta 40.000 €", () => {
    const nacimiento = (orden: number, b: number) =>
      derecho(
        "murcia",
        {
          codigo: "murcia_nacimiento_adopcion",
          titularesConDerecho: 2,
          personas: hijos(orden),
        },
        bi(b)
      )
    expect([
      nacimiento(1, 3_000_000),
      nacimiento(1, 3_000_001),
      nacimiento(3, 1_000_000),
    ]).toEqual([5_000n, 0n, 15_000n])
    const discapacidad = (b: number, d: DiscapacidadFiscal) =>
      derecho(
        "murcia",
        { codigo: "murcia_contribuyentes_discapacidad" },
        { ...bi(b), discapacidadContribuyente: d }
      )
    expect(discapacidad(4_000_000, discapacidad33a64())).toBe(15_000n)
    expect(discapacidad(4_000_001, discapacidad33a64())).toBe(0n)
    expect(discapacidad(2_000_000, sinDiscapacidad)).toBe(0n)
  })

  it("La Rioja nacimiento: 600, 750 y 900 € por orden, 60 € más por hijo en parto múltiple", () => {
    const codigo = "rioja_nacimiento_adopcion_hijos"
    expect(
      derecho("la-rioja", {
        codigo,
        titularesConDerecho: 2,
        personas: hijos(1),
      })
    ).toBe(30_000n)
    expect(
      derecho("la-rioja", {
        codigo,
        titularesConDerecho: 2,
        personas: hijos(2),
      })
    ).toBe(37_500n)
    expect(
      derecho("la-rioja", {
        codigo,
        titularesConDerecho: 2,
        modalidad: { partoMultiple: true },
        personas: hijos(1, 2),
      })
    ).toBe(73_500n)
    expect(derecho("la-rioja", { codigo, personas: hijos(3) })).toBe(90_000n)
  })

  it("Valenciana familia numerosa o monoparental: importe entero bajo el umbral y en línea recta hasta el máximo", () => {
    const codigo = "valenciana_familia_numerosa_monoparental"
    const fn = (
      categoriaFamiliaNumerosa: "general" | "especial",
      bl: number,
      titularesConDerecho = 1
    ) =>
      derecho(
        "comunitat-valenciana",
        {
          codigo,
          titularesConDerecho,
          modalidad: { categoriaFamiliaNumerosa },
        },
        {
          baseLiquidableGeneralYAhorroCentimos: bl,
        }
      )
    expect(fn("general", 2_700_000)).toBe(33_000n)
    expect(fn("general", 2_700_001)).toBe(33_000n)
    expect(fn("general", 2_850_000, 2)).toBe(8_250n)
    expect(fn("general", 3_000_000)).toBe(0n)
    expect(fn("especial", 3_300_000)).toBe(33_000n)
    expect(fn("especial", 3_500_001)).toBe(0n)
  })

  it("escalas por orden y fronteras de edad, municipio y discapacidad", () => {
    expect(
      derecho("canarias", {
        codigo: "canarias_nacimiento_adopcion_hijos",
        personas: hijos(3),
      })
    ).toBe(53_000n)
    expect(
      derecho("canarias", {
        codigo: "canarias_nacimiento_adopcion_hijos",
        personas: hijos(4),
      })
    ).toBe(79_600n)
    const enfermedad = {
      codigo: "canarias_gasto_enfermedad",
      baseCentimos: 500_000,
    }
    expect(derecho("canarias", enfermedad, { edadContribuyente: 65 })).toBe(
      60_000n
    )
    expect(derecho("canarias", enfermedad, { edadContribuyente: 64 })).toBe(
      50_000n
    )
    expect(
      derecho("canarias", enfermedad, {
        discapacidadContribuyente: discapacidad65,
      })
    ).toBe(60_000n)
    const cyl = "cyl_nacimiento_adopcion_hijos"
    expect(
      derecho("castilla-y-leon", { codigo: cyl, personas: hijos(3) })
    ).toBe(235_100n)
    const rural = { municipioCualificado: true }
    expect(
      derecho("castilla-y-leon", {
        codigo: cyl,
        modalidad: rural,
        personas: hijos(1),
      })
    ).toBe(142_000n)
    expect(
      derecho("castilla-y-leon", {
        codigo: cyl,
        modalidad: rural,
        personas: [{ orden: 3, discapacidad: discapacidad65 }],
      })
    ).toBe(660_000n)
    expect(
      derecho(
        "galicia",
        { codigo: "galicia_nacimiento_adopcion_hijos", personas: hijos(3) },
        bi(1_500_000)
      )
    ).toBe(240_000n)
    expect(
      derecho(
        "murcia",
        { codigo: "murcia_nacimiento_adopcion", personas: hijos(2) },
        bi(1_000_000)
      )
    ).toBe(20_000n)
    const libros = {
      codigo: "balears_libros_texto",
      personas: [{ gastoCentimos: 40_000 }],
    }
    expect(derecho("illes-balears", libros, { edadContribuyente: 30 })).toBe(
      22_000n
    )
    const andalucia = "andalucia_nacimiento_adopcion_acogimiento_menores"
    expect(derecho("andalucia", { codigo: andalucia, modalidad: rural })).toBe(
      40_000n
    )
    expect(
      derecho("andalucia", {
        codigo: andalucia,
        unidades: 2,
        modalidad: { partoMultiple: true },
      })
    ).toBe(80_000n)
  })

  it("la edad solo se pide cuando decide el límite", () => {
    const sinEdad = (
      residencia: Residencia,
      solicitud: SolicitudDeduccionAutonomica2025,
      discapacidadContribuyente: DiscapacidadFiscal = sinDiscapacidad
    ) => {
      const r = evaluarDeduccionesAutonomicas2025({
        ejercicio: 2025,
        residencia,
        baseImponibleGeneralCentimos: 2_000_000,
        baseImponibleAhorroCentimos: 0,
        cuotaIntegraAutonomicaCentimos: 10_000_000,
        discapacidadContribuyente,
        solicitudes: [solicitud],
      })
      return r._tag === "Calculadas"
        ? r.deducciones[0]!.derechoCentimos
        : r.motivo
    }
    const libros = {
      codigo: "balears_libros_texto",
      personas: [{ gastoCentimos: 40_000 }],
    }
    expect(
      sinEdad("illes-balears", {
        ...libros,
        modalidad: { categoriaFamiliaNumerosa: "general" },
      })
    ).toBe(35_000n)
    expect(sinEdad("illes-balears", libros)).toBe("ParametrosInvalidos")
    expect(
      sinEdad(
        "canarias",
        { codigo: "canarias_gasto_enfermedad", baseCentimos: 500_000 },
        discapacidad65
      )
    ).toBe(60_000n)
  })

  it("las fichas de base propia no la reparten entre titulares", () => {
    expect(
      derecho("canarias", {
        codigo: "canarias_gasto_enfermedad",
        baseCentimos: 500_000,
        titularesConDerecho: 2,
      })
    ).toBe("ParametrosInvalidos")
    expect(
      derecho("aragon", {
        codigo: "aragon_donaciones_ecologicas_idi",
        baseCentimos: 30_000,
        titularesConDerecho: 2,
      })
    ).toBe("ParametrosInvalidos")
  })

  it("'personas' tiene que ser una lista de objetos", () => {
    const codigo = "canarias_nacimiento_adopcion_hijos"
    const mal = (personas: unknown) =>
      evaluar("canarias", {
        codigo,
        personas,
      } as unknown as SolicitudDeduccionAutonomica2025)
    for (const personas of [{ orden: 1 }, [null], "1"]) {
      const r = mal(personas)
      expect(r._tag === "Rechazadas" && r.motivo).toBe("ParametrosInvalidos")
      expect(r._tag === "Rechazadas" && r.detalle).toContain("personas")
    }
  })

  it("Andalucía: nacimiento y adopción internacional a la vez piden el importe de nacimiento declarado", () => {
    const ambas = (nacimiento: SolicitudDeduccionAutonomica2025) =>
      evaluarDeduccionesAutonomicas2025({
        ejercicio: 2025,
        residencia: "andalucia",
        baseImponibleGeneralCentimos: 2_000_000,
        baseImponibleAhorroCentimos: 0,
        cuotaIntegraAutonomicaCentimos: 1_000_000,
        solicitudes: [
          nacimiento,
          { codigo: "andalucia_adopcion_internacional" },
        ],
      })
    const codigo = "andalucia_nacimiento_adopcion_acogimiento_menores"
    const r = ambas({ codigo })
    expect(r._tag === "Rechazadas" && r.motivo).toBe(
      "RequiereAcreditacionManual2025"
    )
    const declarada = ambas({
      codigo,
      importeAcreditadoCentimos: 20_000,
      requisitosAcreditados: true,
    })
    expect(
      declarada._tag === "Calculadas" && declarada.derechoTotalCentimos
    ).toBe(80_000n)
  })

  it("una ficha con regla sigue admitiendo el importe declarado", () => {
    const r = evaluar("galicia", {
      codigo: "galicia_nacimiento_adopcion_hijos",
      importeAcreditadoCentimos: 30_000,
      requisitosAcreditados: true,
    })
    expect(r._tag === "Calculadas" && r.deducciones[0]!.modo).toBe(
      "acreditacion_manual_trazada"
    )
  })
})

const R = "RequiereAcreditacionManual2025"
const P = "ParametrosInvalidos"

describe("fichas mixtas de 2025: circunstancias personales y familiares", () => {
  it("Andalucía monoparental con ascendientes y asistencia a personas con discapacidad: 80.000 € y reparto solo de la parte por persona", () => {
    const mono = {
      codigo: "andalucia_familia_monoparental_ascendientes_mayores_75",
    }
    expect(derecho("andalucia", mono)).toBe(10_000n)
    expect(
      derecho("andalucia", { ...mono, unidades: 2, titularesConDerecho: 2 })
    ).toBe(20_000n)
    expect(derecho("andalucia", mono, bi(8_000_001))).toBe(0n)
    const asistencia = { codigo: "andalucia_asistencia_personas_discapacidad" }
    expect(
      derecho("andalucia", {
        ...asistencia,
        titularesConDerecho: 2,
        baseCentimos: 300_000,
      })
    ).toBe(55_000n)
    expect(
      derecho("andalucia", {
        ...asistencia,
        unidades: 0,
        baseCentimos: 100_000,
      })
    ).toBe(20_000n)
    expect(
      derecho(
        "andalucia",
        { ...asistencia, baseCentimos: 100_000 },
        bi(8_000_001)
      )
    ).toBe(20_000n)
    expect(derecho("andalucia", asistencia, bi(8_000_001))).toBe(0n)
  })

  it("Aragón: hijo con discapacidad, adopción internacional y primer o segundo hijo en municipio pequeño", () => {
    const disc = { codigo: "aragon_nacimiento_adopcion_hijo_discapacidad_33" }
    expect(derecho("aragon", disc)).toBe(20_000n)
    expect(
      derecho("aragon", {
        ...disc,
        titularesConDerecho: 2,
        modalidad: { municipioCualificado: true },
      })
    ).toBe(12_000n)
    const adopcion = { codigo: "aragon_adopcion_internacional" }
    expect(
      derecho("aragon", {
        ...adopcion,
        modalidad: { municipioCualificado: true },
      })
    ).toBe(72_000n)
    expect(derecho("aragon", { ...adopcion, titularesConDerecho: 2 })).toBe(
      30_000n
    )
    const pequeno = {
      codigo: "aragon_primer_segundo_hijo_poblaciones_menos_10000",
      personas: hijos(1, 2),
    }
    expect(derecho("aragon", pequeno, bi(2_300_000))).toBe(50_000n)
    expect(
      derecho("aragon", { ...pequeno, titularesConDerecho: 2 }, bi(2_300_000))
    ).toBe(25_000n)
    expect(derecho("aragon", pequeno, bi(2_300_001))).toBe(25_000n)
    expect(derecho("aragon", { ...pequeno, personas: hijos(3) })).toBe(0n)
  })

  it("Aragón guardería: 15 % hasta 250 € (125 € el año en que cumple 3), bases liquidables y BI del ahorro", () => {
    const codigo = "aragon_guarderia_menores_3"
    const hijo = (edad: number, gastoCentimos = 300_000) => ({
      codigo,
      personas: [{ edad, gastoCentimos }],
    })
    expect(derecho("aragon", hijo(1))).toBe(25_000n)
    expect(derecho("aragon", hijo(3))).toBe(12_500n)
    expect(
      derecho("aragon", {
        ...hijo(1),
        modalidad: { municipioCualificado: true },
      })
    ).toBe(30_000n)
    expect(derecho("aragon", hijo(1, 100_000))).toBe(15_000n)
    expect(derecho("aragon", hijo(4))).toBe(P)
    expect(
      derecho("aragon", hijo(1), { baseImponibleAhorroCentimos: 400_001 })
    ).toBe(0n)
    expect(
      derecho("aragon", hijo(1), {
        ...bi(3_600_000),
        baseLiquidableGeneralYAhorroCentimos: 3_400_000,
      })
    ).toBe(R)
    expect(
      derecho("aragon", hijo(1), {
        ...bi(3_500_000),
        baseLiquidableGeneralYAhorroCentimos: 3_500_000,
      })
    ).toBe(0n)
  })

  it("Asturias descendientes hasta 25 años y centros de 0 a 3: límites de renta, edades y ayudas restadas tras el tope", () => {
    const cuidado = {
      codigo: "asturias_cuidado_descendientes_hasta_25",
      titularesConDerecho: 2,
    }
    expect(
      derecho("asturias", {
        ...cuidado,
        personas: [{ edad: 10 }, { edad: 25 }],
      })
    ).toBe(60_000n)
    expect(
      derecho(
        "asturias",
        { ...cuidado, personas: [{ edad: 10 }] },
        bi(3_500_001)
      )
    ).toBe(0n)
    expect(derecho("asturias", { ...cuidado, personas: [{ edad: 26 }] })).toBe(
      R
    )
    expect(
      derecho(
        "asturias",
        { ...cuidado, personas: [{ edad: 10 }] },
        { fechaDevengo: "2025-06-30" }
      )
    ).toBe(R)
    expect(derecho("asturias", { ...cuidado, personas: [{}] })).toBe(P)
    const centros = (ayudasCentimos: number, edad = 1) => ({
      codigo: "asturias_centros_cero_tres",
      personas: [{ edad, gastoCentimos: 400_000, ayudasCentimos }],
    })
    expect(derecho("asturias", centros(10_000))).toBe(40_000n)
    expect(derecho("asturias", centros(60_000))).toBe(0n)
    expect(derecho("asturias", centros(10_000), bi(2_600_001))).toBe(0n)
    expect(
      derecho(
        "asturias",
        { ...centros(10_000), modalidad: { municipioCualificado: true } },
        bi(3_000_000)
      )
    ).toBe(90_000n)
    expect(derecho("asturias", centros(0, 3))).toBe(R)
  })

  it("Balears adopción y nacimiento: escala por orden, techos con familia numerosa y las dos mitades", () => {
    const adopcion = { codigo: "balears_adopcion", personas: hijos(1, 3) }
    expect(derecho("illes-balears", adopcion)).toBe(200_000n)
    expect(
      derecho("illes-balears", { ...adopcion, titularesConDerecho: 2 })
    ).toBe(100_000n)
    expect(derecho("illes-balears", adopcion, bi(3_300_001))).toBe(0n)
    expect(
      derecho(
        "illes-balears",
        {
          ...adopcion,
          personas: hijos(1),
          modalidad: { categoriaFamiliaNumerosa: "general" },
        },
        bi(3_960_000)
      )
    ).toBe(80_000n)
    const nacimiento = { codigo: "balears_nacimiento", personas: hijos(2) }
    expect(derecho("illes-balears", nacimiento)).toBe(100_000n)
    expect(
      derecho("illes-balears", { ...nacimiento, titularesConDerecho: 2 })
    ).toBe(50_000n)
    expect(derecho("illes-balears", nacimiento, bi(5_280_001))).toBe(50_000n)
    expect(
      derecho(
        "illes-balears",
        { ...nacimiento, titularesConDerecho: 2 },
        bi(5_280_001)
      )
    ).toBe(25_000n)
    expect(
      derecho(
        "illes-balears",
        { ...nacimiento, modalidad: { colectivoCualificado: true } },
        bi(6_336_000)
      )
    ).toBe(100_000n)
    expect(
      derecho("illes-balears", { ...nacimiento, titularesConDerecho: 3 })
    ).toBe(P)
    expect(
      derecho(
        "illes-balears",
        { ...nacimiento, titularesConDerecho: 2 },
        { fechaDevengo: "2025-07-24" }
      )
    ).toBe(R)
  })

  it("Canarias acogimiento, monoparental, guardería, familiares dependientes y discapacidad o 65 años", () => {
    const acogimiento = { codigo: "canarias_acogimiento_menores" }
    expect(
      derecho("canarias", {
        ...acogimiento,
        titularesConDerecho: 2,
        personas: [{ dias: 365 }, { dias: 73 }],
      })
    ).toBe(19_800n)
    expect(
      derecho(
        "canarias",
        { ...acogimiento, personas: [{ dias: 30 }] },
        { fechaDevengo: "2025-03-01" }
      )
    ).toBe(16_500n)
    expect(
      derecho(
        "canarias",
        { ...acogimiento, personas: [{ dias: 61 }] },
        { fechaDevengo: "2025-03-01" }
      )
    ).toBe(P)
    const mono = { codigo: "canarias_familias_monoparentales" }
    expect(derecho("canarias", mono, bi(4_645_500))).toBe(13_300n)
    expect(derecho("canarias", mono, bi(4_645_501))).toBe(0n)
    const guarderia = (
      edad: number,
      gastoCentimos: number,
      ayudasCentimos = 0
    ) => ({
      codigo: "canarias_custodia_guarderias",
      personas: [{ edad, gastoCentimos, ayudasCentimos }],
    })
    expect(derecho("canarias", guarderia(1, 400_000, 100_000))).toBe(53_000n)
    expect(
      derecho("canarias", {
        ...guarderia(1, 400_000, 100_000),
        titularesConDerecho: 2,
      })
    ).toBe(26_500n)
    expect(derecho("canarias", guarderia(2, 100_000))).toBe(18_000n)
    expect(derecho("canarias", guarderia(3, 100_000))).toBe(R)
    const familiares = {
      codigo: "canarias_familiares_dependientes_discapacidad",
      titularesConDerecho: 2,
    }
    expect(derecho("canarias", { ...familiares, baseCentimos: 300_000 })).toBe(
      80_000n
    )
    expect(
      derecho(
        "canarias",
        { ...familiares, baseCentimos: 300_000 },
        bi(4_645_501)
      )
    ).toBe(R)
    expect(derecho("canarias", familiares, bi(4_645_501))).toBe(0n)
    const mayores = { codigo: "canarias_discapacidad_mayores_65" }
    expect(
      derecho("canarias", mayores, {
        edadContribuyente: 66,
        discapacidadContribuyente: discapacidad33a64(),
      })
    ).toBe(56_000n)
    expect(
      derecho("canarias", mayores, {
        discapacidadContribuyente: discapacidad33a64(),
      })
    ).toBe(40_000n)
    expect(derecho("canarias", mayores, { edadContribuyente: 70 })).toBe(
      16_000n
    )
    expect(
      derecho("canarias", mayores, { edadContribuyente: 70, ...bi(4_645_501) })
    ).toBe(0n)
  })

  it("Cantabria acogimiento y guarderías: máximo de 1.200 € y tope por hijo", () => {
    const acogimiento = { codigo: "cantabria_acogimiento_familiar_menores" }
    expect(
      derecho("cantabria", {
        ...acogimiento,
        unidades: 6,
        titularesConDerecho: 2,
      })
    ).toBe(60_000n)
    expect(derecho("cantabria", { ...acogimiento, unidades: 2 })).toBe(48_000n)
    expect(
      derecho("cantabria", {
        codigo: "cantabria_gastos_guarderia",
        personas: [{ gastoCentimos: 100_000 }, { gastoCentimos: 300_000 }],
      })
    ).toBe(45_000n)
    const rural = {
      codigo: "cantabria_guarderia_municipios_riesgo_despoblamiento",
    }
    expect(
      derecho("cantabria", {
        ...rural,
        titularesConDerecho: 2,
        personas: [{ gastoCentimos: 100_000 }],
      })
    ).toBe(15_000n)
    expect(
      derecho("cantabria", { ...rural, personas: [{ gastoCentimos: 300_000 }] })
    ).toBe(60_000n)
  })

  it("Castilla-La Mancha guardería, ascendientes de 75 años y acogimientos de más de 183 días", () => {
    const guarderia = (
      edad: number,
      gastoCentimos: number,
      ayudasCentimos = 0
    ) => ({
      codigo: "clm_gastos_guarderia",
      personas: [{ edad, gastoCentimos, ayudasCentimos }],
    })
    expect(derecho("castilla-la-mancha", guarderia(2, 200_000, 50_000))).toBe(
      45_000n
    )
    expect(derecho("castilla-la-mancha", guarderia(3, 200_000))).toBe(25_000n)
    expect(
      derecho("castilla-la-mancha", {
        ...guarderia(1, 300_000),
        titularesConDerecho: 2,
      })
    ).toBe(25_000n)
    expect(
      derecho("castilla-la-mancha", guarderia(1, 300_000), bi(2_700_001))
    ).toBe(0n)
    expect(derecho("castilla-la-mancha", guarderia(4, 300_000))).toBe(P)
    const ascendientes = {
      codigo: "clm_cuidado_ascendientes_mayores_75",
      unidades: 2,
      titularesConDerecho: 2,
    }
    expect(derecho("castilla-la-mancha", ascendientes)).toBe(15_000n)
    expect(derecho("castilla-la-mancha", ascendientes, bi(2_700_001))).toBe(0n)
    const menores = {
      codigo: "clm_acogimiento_familiar_no_remunerado_menores",
      personas: [{ dias: 200 }, { dias: 184 }, { dias: 183 }],
    }
    expect(derecho("castilla-la-mancha", menores, bi(1_250_000))).toBe(110_000n)
    expect(
      derecho(
        "castilla-la-mancha",
        { ...menores, titularesConDerecho: 2 },
        bi(1_250_000)
      )
    ).toBe(55_000n)
    expect(derecho("castilla-la-mancha", menores, bi(1_250_001))).toBe(0n)
    expect(
      derecho(
        "castilla-la-mancha",
        {
          codigo: "clm_acogimiento_no_remunerado_mayores_65_discapacidad",
          personas: [{ dias: 184 }],
        },
        bi(1_000_000)
      )
    ).toBe(60_000n)
  })

  it("Castilla y León partos múltiples, gastos de adopción y rehabilitación con base máxima", () => {
    const multiples = { codigo: "cyl_partos_adopciones_multiples" }
    expect(
      derecho("castilla-y-leon", { ...multiples, personas: hijos(1, 2) })
    ).toBe(124_250n)
    expect(
      derecho("castilla-y-leon", {
        ...multiples,
        titularesConDerecho: 2,
        personas: hijos(1, 2),
      })
    ).toBe(62_125n)
    expect(
      derecho("castilla-y-leon", {
        ...multiples,
        personas: hijos(1, 2, 3),
        modalidad: { municipioCualificado: true },
      })
    ).toBe(679_000n)
    expect(
      derecho("castilla-y-leon", {
        ...multiples,
        personas: [
          { orden: 1 },
          { orden: 2, discapacidad: discapacidad33a64() },
        ],
      })
    ).toBe(198_000n)
    expect(
      derecho("castilla-y-leon", { ...multiples, personas: hijos(1) })
    ).toBe(P)
    const adopcion = { codigo: "cyl_gastos_adopcion" }
    expect(derecho("castilla-y-leon", adopcion)).toBe(78_400n)
    expect(
      derecho("castilla-y-leon", { ...adopcion, titularesConDerecho: 2 })
    ).toBe(39_200n)
    expect(
      derecho("castilla-y-leon", {
        ...adopcion,
        modalidad: { colectivoCualificado: true },
      })
    ).toBe(362_500n)
    const rehabilitacion = {
      codigo:
        "cyl_rehabilitacion_subvencionada_eficiencia_sostenibilidad_discapacidad",
    }
    expect(
      derecho("castilla-y-leon", { ...rehabilitacion, baseCentimos: 3_000_000 })
    ).toBe(300_000n)
    expect(
      derecho("castilla-y-leon", { ...rehabilitacion, baseCentimos: 1_000_000 })
    ).toBe(150_000n)
  })

  it("Extremadura acogimiento por días, cuidado de hijos hasta 14 años y familiares con discapacidad", () => {
    const acogimiento = {
      codigo: "extremadura_acogimiento_menores",
      personas: [{ dias: 183 }, { dias: 91 }, { dias: 90 }],
    }
    expect(derecho("extremadura", acogimiento)).toBe(37_500n)
    expect(
      derecho("extremadura", { ...acogimiento, titularesConDerecho: 2 })
    ).toBe(18_750n)
    const cuidado = {
      codigo: "extremadura_cuidado_hijos_hasta_14",
      baseCentimos: 500_000,
    }
    expect(derecho("extremadura", cuidado, bi(2_800_000))).toBe(40_000n)
    expect(derecho("extremadura", { ...cuidado, titularesConDerecho: 2 })).toBe(
      20_000n
    )
    expect(derecho("extremadura", cuidado, bi(2_800_001))).toBe(0n)
    expect(
      derecho(
        "extremadura",
        { ...cuidado, modalidad: { municipioCualificado: true } },
        bi(2_800_001)
      )
    ).toBe(R)
    expect(
      derecho(
        "extremadura",
        {
          ...cuidado,
          modalidad: {
            municipioCualificado: true,
            categoriaFamiliaNumerosa: "general",
          },
        },
        bi(5_000_000)
      )
    ).toBe(40_000n)
    const familiares = { codigo: "extremadura_cuidado_familiares_discapacidad" }
    expect(derecho("extremadura", familiares, bi(1_900_000))).toBe(15_000n)
    expect(
      derecho(
        "extremadura",
        { ...familiares, modalidad: { colectivoCualificado: true } },
        bi(1_900_000)
      )
    ).toBe(22_000n)
    expect(derecho("extremadura", familiares, bi(1_900_001))).toBe(0n)
  })

  it("Galicia dos hijos, acogimiento, cuidado de hijos y ayuda de terceros: BI menos mínimo autonómico", () => {
    const renta = (centimos: number) => ({
      ...bi(centimos + 1_000_000),
      minimoPersonalFamiliarAutonomicoCentimos: 1_000_000,
    })
    expect(derecho("galicia", { codigo: "galicia_familias_dos_hijos" })).toBe(
      25_000n
    )
    expect(
      derecho("galicia", {
        codigo: "galicia_familias_dos_hijos",
        titularesConDerecho: 2,
        modalidad: { discapacidad65: true },
      })
    ).toBe(25_000n)
    expect(
      derecho("galicia", {
        codigo: "galicia_acogimiento_menores",
        unidades: 2,
        titularesConDerecho: 2,
      })
    ).toBe(30_000n)
    const cuidado = {
      codigo: "galicia_cuidado_hijos_menores",
      baseCentimos: 200_000,
    }
    expect(derecho("galicia", cuidado, renta(2_200_000))).toBe(40_000n)
    expect(
      derecho(
        "galicia",
        { ...cuidado, modalidad: { numeroHijos: 2 } },
        renta(2_200_000)
      )
    ).toBe(60_000n)
    expect(
      derecho(
        "galicia",
        { ...cuidado, titularesConDerecho: 2, modalidad: { numeroHijos: 2 } },
        renta(2_200_000)
      )
    ).toBe(30_000n)
    expect(derecho("galicia", cuidado, renta(2_200_001))).toBe(0n)
    const terceros = {
      codigo: "galicia_discapacidad_mayor_65_ayuda_terceras_personas",
      baseCentimos: 1_000_000,
    }
    const mayor = {
      edadContribuyente: 70,
      discapacidadContribuyente: discapacidad65,
    }
    expect(
      derecho("galicia", terceros, { ...renta(2_200_000), ...mayor })
    ).toBe(60_000n)
    expect(
      derecho("galicia", { ...terceros, baseCentimos: 300_000 }, mayor)
    ).toBe(30_000n)
    expect(
      derecho("galicia", terceros, { ...mayor, edadContribuyente: 64 })
    ).toBe(0n)
    expect(
      derecho(
        "galicia",
        { ...terceros, modalidad: { colectivoCualificado: true } },
        {
          edadContribuyente: 70,
          discapacidadContribuyente: discapacidad33a64(),
        }
      )
    ).toBe(60_000n)
    expect(
      derecho("galicia", terceros, { ...renta(2_200_001), ...mayor })
    ).toBe(0n)
  })

  it("Madrid adopción internacional, acogimientos y cuidado de hijos dependientes por la unidad familiar", () => {
    const adopcion = { codigo: "madrid_adopcion_internacional" }
    expect(derecho("madrid", adopcion)).toBe(72_170n)
    expect(derecho("madrid", { ...adopcion, titularesConDerecho: 2 })).toBe(
      54_128n
    )
    expect(derecho("madrid", { ...adopcion, titularesConDerecho: 3 })).toBe(P)
    const menores = {
      codigo: "madrid_acogimiento_familiar_menores",
      personas: [{ dias: 184 }, { dias: 184 }, { dias: 184 }, { dias: 100 }],
    }
    expect(derecho("madrid", menores, bi(2_641_422))).toBe(231_975n)
    expect(derecho("madrid", { ...menores, titularesConDerecho: 2 })).toBe(
      115_988n
    )
    expect(derecho("madrid", menores, bi(2_641_423))).toBe(0n)
    expect(
      derecho("madrid", {
        codigo: "madrid_acogimiento_mayores_65_discapacidad",
        titularesConDerecho: 2,
        personas: [{ dias: 184 }],
      })
    ).toBe(77_325n)
    const cuidado = (baseCentimos: number, resto = 0, numerosa = false) => ({
      codigo: "madrid_cuidado_hijos_mayores_dependientes_discapacidad",
      baseCentimos,
      modalidad: {
        unidadFamiliar: { miembros: 2, basesImponiblesRestoCentimos: resto },
        ...(numerosa ? { categoriaFamiliaNumerosa: "general" as const } : {}),
      },
    })
    expect(derecho("madrid", cuidado(300_000))).toBe(46_395n)
    expect(derecho("madrid", cuidado(100_000))).toBe(25_000n)
    expect(derecho("madrid", cuidado(300_000, 0, true))).toBe(61_860n)
    expect(derecho("madrid", cuidado(300_000, 4_186_000))).toBe(46_395n)
    expect(derecho("madrid", cuidado(300_000, 4_186_001))).toBe(0n)
    expect(
      derecho("madrid", {
        codigo: "madrid_cuidado_hijos_mayores_dependientes_discapacidad",
        baseCentimos: 1,
      })
    ).toBe(R)
  })

  it("Murcia conciliación, acogimiento de mayores y monoparental", () => {
    const conciliacion = (baseCentimos: number, resto: number) => ({
      codigo: "murcia_conciliacion",
      baseCentimos,
      modalidad: {
        unidadFamiliar: { miembros: 3, basesImponiblesRestoCentimos: resto },
      },
    })
    expect(derecho("murcia", conciliacion(300_000, 1_400_000))).toBe(40_000n)
    expect(derecho("murcia", conciliacion(100_000, 0))).toBe(20_000n)
    expect(derecho("murcia", conciliacion(300_000, 1_400_001))).toBe(0n)
    expect(
      derecho("murcia", {
        codigo: "murcia_conciliacion",
        baseCentimos: 100_000,
      })
    ).toBe(R)
    const acogidos = (dias: number) => ({
      codigo: "murcia_acogimiento_mayores_65_discapacidad",
      titularesConDerecho: 2,
      personas: [{ dias }],
    })
    expect(derecho("murcia", acogidos(184), bi(9_000_000))).toBe(30_000n)
    expect(derecho("murcia", acogidos(183))).toBe(0n)
    const mono = { codigo: "murcia_familia_monoparental" }
    expect(derecho("murcia", { ...mono, baseCentimos: 1_524_000 })).toBe(
      30_300n
    )
    expect(derecho("murcia", { ...mono, baseCentimos: 1_524_001 })).toBe(0n)
    expect(derecho("murcia", mono)).toBe(P)
  })

  it("La Rioja acogimiento con estancias cortas agrupadas y escolarización de 0 a 3 con 0500 y 0510", () => {
    const acogidos = (...dias: ReadonlyArray<number>) => ({
      codigo: "rioja_menor_acogimiento_guarda_adopcion",
      personas: dias.map((d) => ({ dias: d })),
    })
    expect(derecho("la-rioja", acogidos(183, 100))).toBe(45_000n)
    expect(
      derecho("la-rioja", { ...acogidos(183, 100), titularesConDerecho: 2 })
    ).toBe(22_500n)
    expect(derecho("la-rioja", acogidos(50, 50))).toBe(15_000n)
    expect(derecho("la-rioja", acogidos(50))).toBe(0n)
    expect(derecho("la-rioja", acogidos(50, 40))).toBe(R)
    expect(derecho("la-rioja", acogidos(200, 50, 50))).toBe(R)
    const escolar = {
      codigo: "rioja_hijo_0_3_escolarizado",
      personas: [{ gastoCentimos: 400_000, ayudasCentimos: 100_000 }],
    }
    const bases = (general: number, ahorro: number) => ({
      baseLiquidableGeneralYAhorroCentimos: general + ahorro,
      baseLiquidableAhorroCentimos: ahorro,
    })
    expect(derecho("la-rioja", escolar, bases(1_803_000, 180_000))).toBe(
      60_000n
    )
    expect(
      derecho(
        "la-rioja",
        { ...escolar, titularesConDerecho: 2 },
        bases(1_000_000, 0)
      )
    ).toBe(30_000n)
    expect(derecho("la-rioja", escolar, bases(1_803_001, 0))).toBe(0n)
    expect(derecho("la-rioja", escolar, bases(1_000_000, 180_001))).toBe(0n)
    expect(derecho("la-rioja", escolar)).toBe(P)
  })

  it("Comunitat Valenciana: nacimientos, discapacidad, guardería por días y mayores de 65 con el coeficiente de bases liquidables", () => {
    const v = "comunitat-valenciana"
    const bl = (centimos: number) => ({
      baseLiquidableGeneralYAhorroCentimos: centimos,
    })
    const multiples = { codigo: "valenciana_nacimiento_adopcion_multiples" }
    expect(derecho(v, multiples)).toBe(24_600n)
    expect(derecho(v, { ...multiples, titularesConDerecho: 2 })).toBe(12_300n)
    expect(derecho(v, multiples, bl(2_850_000))).toBe(12_300n)
    expect(derecho(v, multiples, bl(3_000_001))).toBe(0n)
    const discapacidad = {
      codigo: "valenciana_nacimiento_adopcion_acogimiento_discapacidad",
      unidades: 2,
    }
    expect(
      derecho(v, { ...discapacidad, modalidad: { colectivoCualificado: true } })
    ).toBe(60_600n)
    expect(derecho(v, discapacidad, { fechaDevengo: "2025-12-29" })).toBe(
      49_200n
    )
    const guarderia = (dias: number, gastoCentimos = 300_000) => ({
      codigo: "valenciana_custodia_guarderias_menores_3",
      personas: [{ dias, gastoCentimos }],
    })
    expect(derecho(v, guarderia(365))).toBe(29_700n)
    expect(derecho(v, guarderia(73))).toBe(5_940n)
    expect(derecho(v, guarderia(365, 100_000))).toBe(15_000n)
    expect(derecho(v, { ...guarderia(365), titularesConDerecho: 2 })).toBe(
      14_850n
    )
    expect(derecho(v, guarderia(365), bl(2_850_000))).toBe(14_850n)
    const mayor = { codigo: "valenciana_discapacidad_65" }
    expect(
      derecho(v, mayor, {
        edadContribuyente: 66,
        discapacidadContribuyente: discapacidad33a64(),
      })
    ).toBe(19_700n)
    expect(
      derecho(v, mayor, { discapacidadContribuyente: discapacidad33a64() })
    ).toBe(0n)
    const nacimiento = {
      codigo: "valenciana_nacimiento_adopcion_guarda_acogimiento",
      personas: hijos(1, 3),
    }
    expect(derecho(v, nacimiento)).toBe(150_000n)
    expect(derecho(v, { ...nacimiento, titularesConDerecho: 2 })).toBe(75_000n)
    expect(
      derecho(v, { ...nacimiento, personas: hijos(2) }, bl(2_850_000))
    ).toBe(37_500n)
    expect(derecho(v, nacimiento, { fechaDevengo: "2025-05-31" })).toBe(R)
  })

  it("pares incompatibles respecto de la misma persona: la primera ficha pide el importe declarado", () => {
    const motivo = (
      residencia: Residencia,
      solicitudes: ReadonlyArray<SolicitudDeduccionAutonomica2025>
    ) => {
      const r = evaluarDeduccionesAutonomicas2025({
        ejercicio: 2025,
        residencia,
        baseImponibleGeneralCentimos: 2_000_000,
        baseImponibleAhorroCentimos: 0,
        cuotaIntegraAutonomicaCentimos: 10_000_000,
        solicitudes,
      })
      return r._tag === "Calculadas"
        ? r.deducciones.map((d) => d.derechoCentimos)
        : r.motivo
    }
    const declarada = (codigo: string, importeAcreditadoCentimos = 10_000) => ({
      codigo,
      importeAcreditadoCentimos,
      requisitosAcreditados: true,
    })
    expect(
      motivo("aragon", [
        {
          codigo: "aragon_primer_segundo_hijo_poblaciones_menos_10000",
          personas: hijos(1),
        },
        { codigo: "aragon_nacimiento_adopcion_hijo_discapacidad_33" },
      ])
    ).toBe(R)
    expect(
      motivo("castilla-la-mancha", [
        { codigo: "clm_cuidado_ascendientes_mayores_75" },
        declarada("clm_discapacidad_ascendientes_descendientes"),
      ])
    ).toBe(R)
    // Andalucía: solo choca la parte de cuotas de la asistencia (art. 19.3).
    expect(
      motivo("andalucia", [
        {
          codigo: "andalucia_asistencia_personas_discapacidad",
          unidades: 0,
          baseCentimos: 100_000,
        },
        declarada("andalucia_ayuda_domestica"),
      ])
    ).toBe(R)
    expect(
      motivo("andalucia", [
        { codigo: "andalucia_asistencia_personas_discapacidad" },
        declarada("andalucia_ayuda_domestica"),
      ])
    ).toEqual([10_000n, 10_000n])
    // Asturias: con hijos distintos caben las dos si centros llega declarada.
    expect(
      motivo("asturias", [
        {
          codigo: "asturias_centros_cero_tres",
          personas: [{ edad: 1, gastoCentimos: 400_000 }],
        },
        {
          codigo: "asturias_cuidado_descendientes_hasta_25",
          personas: [{ edad: 10 }],
        },
      ])
    ).toBe(R)
    expect(
      motivo("asturias", [
        declarada("asturias_centros_cero_tres", 50_000),
        {
          codigo: "asturias_cuidado_descendientes_hasta_25",
          personas: [{ edad: 10 }],
        },
      ])
    ).toEqual([50_000n, 60_000n])
  })

  it("umbrales, porcentajes por debajo del tope, edades, días y fechas de las fichas familiares", () => {
    const sinTope = (gastoCentimos: number, edad = 1, riesgo = false) => ({
      codigo: "asturias_centros_cero_tres",
      personas: [{ edad, gastoCentimos }],
      ...(riesgo ? { modalidad: { municipioCualificado: true } } : {}),
    })
    const cuidado = {
      codigo: "asturias_cuidado_descendientes_hasta_25",
      personas: [{ edad: 10 }],
    }
    const rioja = (...dias: ReadonlyArray<number>) => ({
      codigo: "rioja_menor_acogimiento_guarda_adopcion",
      personas: dias.map((d) => ({ dias: d })),
    })
    const galicia = {
      ...bi(3_000_000),
      minimoPersonalFamiliarAutonomicoCentimos: 1_000_000,
    }
    const v = "comunitat-valenciana"
    const casos: ReadonlyArray<
      readonly [
        string,
        Residencia,
        SolicitudDeduccionAutonomica2025,
        Parameters<typeof evaluar>[2],
        bigint | string,
      ]
    > = [
      [
        "Andalucía monoparental, BI 80.000,00",
        "andalucia",
        { codigo: "andalucia_familia_monoparental_ascendientes_mayores_75" },
        bi(8_000_000),
        10_000n,
      ],
      [
        "Andalucía asistencia, BI 80.000,00",
        "andalucia",
        { codigo: "andalucia_asistencia_personas_discapacidad" },
        bi(8_000_000),
        10_000n,
      ],
      [
        "Andalucía asistencia, BI 90.000,00: solo las cuotas",
        "andalucia",
        {
          codigo: "andalucia_asistencia_personas_discapacidad",
          baseCentimos: 300_000,
        },
        bi(9_000_000),
        50_000n,
      ],
      [
        "Asturias cuidado, BI 35.000,00",
        "asturias",
        cuidado,
        bi(3_500_000),
        60_000n,
      ],
      [
        "Asturias cuidado, devengo 2025-12-31",
        "asturias",
        cuidado,
        { fechaDevengo: "2025-12-31" },
        60_000n,
      ],
      [
        "Asturias 0-3, BI 26.000,00 y 15 %",
        "asturias",
        sinTope(200_000),
        bi(2_600_000),
        30_000n,
      ],
      [
        "Asturias 0-3 en riesgo, BI 35.000,00 y 30 %",
        "asturias",
        sinTope(200_000, 1, true),
        bi(3_500_000),
        60_000n,
      ],
      [
        "Asturias 0-3 en riesgo, BI 35.000,01",
        "asturias",
        sinTope(200_000, 1, true),
        bi(3_500_001),
        0n,
      ],
      [
        "Asturias 0-3, devengo 2025-12-31",
        "asturias",
        sinTope(200_000),
        { fechaDevengo: "2025-12-31" },
        30_000n,
      ],
      ["Asturias 0-3, hijo de 4 años", "asturias", sinTope(200_000, 4), {}, P],
      [
        "Balears adopción, cuarto y quinto hijo",
        "illes-balears",
        { codigo: "balears_adopcion", personas: hijos(4, 5) },
        {},
        280_000n,
      ],
      [
        "Balears adopción numerosa, BI 39.600,01",
        "illes-balears",
        {
          codigo: "balears_adopcion",
          personas: hijos(1),
          modalidad: { categoriaFamiliaNumerosa: "general" },
        },
        bi(3_960_001),
        0n,
      ],
      [
        "Balears nacimiento numerosa, BI 63.360,01",
        "illes-balears",
        {
          codigo: "balears_nacimiento",
          personas: hijos(2),
          modalidad: { categoriaFamiliaNumerosa: "general" },
        },
        bi(6_336_001),
        50_000n,
      ],
      [
        "Balears nacimiento, dos progenitores y devengo 2025-07-25",
        "illes-balears",
        {
          codigo: "balears_nacimiento",
          personas: hijos(2),
          titularesConDerecho: 2,
        },
        { fechaDevengo: "2025-07-25" },
        50_000n,
      ],
      [
        "Canarias guarderías, BI 46.455,00",
        "canarias",
        {
          codigo: "canarias_custodia_guarderias",
          personas: [{ edad: 2, gastoCentimos: 100_000 }],
        },
        bi(4_645_500),
        18_000n,
      ],
      [
        "Canarias guarderías, hijo de 4 años",
        "canarias",
        {
          codigo: "canarias_custodia_guarderias",
          personas: [{ edad: 4, gastoCentimos: 100_000 }],
        },
        {},
        P,
      ],
      [
        "Canarias dependientes, BI 46.455,00 y 20 %",
        "canarias",
        {
          codigo: "canarias_familiares_dependientes_discapacidad",
          baseCentimos: 100_000,
        },
        bi(4_645_500),
        80_000n,
      ],
      [
        "Canarias mayores, 65 años y BI 46.455,00",
        "canarias",
        { codigo: "canarias_discapacidad_mayores_65" },
        { edadContribuyente: 65, ...bi(4_645_500) },
        16_000n,
      ],
      [
        "Canarias mayores, 64 años",
        "canarias",
        { codigo: "canarias_discapacidad_mayores_65" },
        { edadContribuyente: 64 },
        0n,
      ],
      [
        "CLM guardería, BI 27.000,00",
        "castilla-la-mancha",
        {
          codigo: "clm_gastos_guarderia",
          personas: [{ edad: 1, gastoCentimos: 100_000 }],
        },
        bi(2_700_000),
        30_000n,
      ],
      [
        "CLM guardería, 3 años con devengo anticipado",
        "castilla-la-mancha",
        {
          codigo: "clm_gastos_guarderia",
          personas: [{ edad: 3, gastoCentimos: 100_000 }],
        },
        { fechaDevengo: "2025-03-01" },
        R,
      ],
      [
        "CLM ascendientes, BI 27.000,00",
        "castilla-la-mancha",
        { codigo: "clm_cuidado_ascendientes_mayores_75" },
        bi(2_700_000),
        15_000n,
      ],
      [
        "CLM acogimiento de mayores, BI 12.500,00",
        "castilla-la-mancha",
        {
          codigo: "clm_acogimiento_no_remunerado_mayores_65_discapacidad",
          personas: [{ dias: 184 }],
        },
        bi(1_250_000),
        60_000n,
      ],
      [
        "CLM acogimiento de mayores, BI 12.500,01",
        "castilla-la-mancha",
        {
          codigo: "clm_acogimiento_no_remunerado_mayores_65_discapacidad",
          personas: [{ dias: 184 }],
        },
        bi(1_250_001),
        0n,
      ],
      [
        "Aragón guardería, 3 años con devengo anticipado",
        "aragon",
        {
          codigo: "aragon_guarderia_menores_3",
          personas: [{ edad: 3, gastoCentimos: 300_000 }],
        },
        { fechaDevengo: "2025-03-01" },
        R,
      ],
      [
        "Aragón guardería, recién nacido",
        "aragon",
        {
          codigo: "aragon_guarderia_menores_3",
          personas: [{ edad: 0, gastoCentimos: 100_000 }],
        },
        {},
        15_000n,
      ],
      [
        "Extremadura cuidado de hijos, 10 % de 1.000,00",
        "extremadura",
        { codigo: "extremadura_cuidado_hijos_hasta_14", baseCentimos: 100_000 },
        {},
        10_000n,
      ],
      [
        "Extremadura acogimiento de 0 días",
        "extremadura",
        { codigo: "extremadura_acogimiento_menores", personas: [{ dias: 0 }] },
        {},
        0n,
      ],
      [
        "Galicia cuidado de hijos, 30 % de 1.000,00",
        "galicia",
        { codigo: "galicia_cuidado_hijos_menores", baseCentimos: 100_000 },
        galicia,
        30_000n,
      ],
      [
        "Galicia cuidado de hijos, dos hijos y tope de 600,00",
        "galicia",
        {
          codigo: "galicia_cuidado_hijos_menores",
          baseCentimos: 300_000,
          modalidad: { numeroHijos: 2 },
        },
        galicia,
        60_000n,
      ],
      [
        "Galicia ayuda de terceros, 65 años",
        "galicia",
        {
          codigo: "galicia_discapacidad_mayor_65_ayuda_terceras_personas",
          baseCentimos: 300_000,
        },
        { edadContribuyente: 65, discapacidadContribuyente: discapacidad65 },
        30_000n,
      ],
      [
        "Madrid cuidado con familia numerosa, 40 % de 1.000,00",
        "madrid",
        {
          codigo: "madrid_cuidado_hijos_mayores_dependientes_discapacidad",
          baseCentimos: 100_000,
          modalidad: {
            categoriaFamiliaNumerosa: "general",
            unidadFamiliar: { miembros: 2, basesImponiblesRestoCentimos: 0 },
          },
        },
        {},
        40_000n,
      ],
      [
        "La Rioja 0-3, 20 % de 1.000,00",
        "la-rioja",
        {
          codigo: "rioja_hijo_0_3_escolarizado",
          personas: [{ gastoCentimos: 100_000 }],
        },
        {
          baseLiquidableGeneralYAhorroCentimos: 1_000_000,
          baseLiquidableAhorroCentimos: 0,
        },
        20_000n,
      ],
      ["La Rioja acogimiento, 90 días", "la-rioja", rioja(90), {}, 0n],
      ["La Rioja acogimiento, 91 días", "la-rioja", rioja(91), {}, 15_000n],
      ["La Rioja acogimiento, 182 días", "la-rioja", rioja(182), {}, 15_000n],
      [
        "La Rioja acogimiento, 45 + 46 días",
        "la-rioja",
        rioja(45, 46),
        {},
        15_000n,
      ],
      [
        "La Rioja acogimiento, 90 + 93 días",
        "la-rioja",
        rioja(90, 93),
        {},
        15_000n,
      ],
      [
        "Valenciana discapacidad, un hijo",
        v,
        { codigo: "valenciana_nacimiento_adopcion_acogimiento_discapacidad" },
        {},
        24_600n,
      ],
      [
        "Valenciana discapacidad, devengo 2025-10-01",
        v,
        { codigo: "valenciana_nacimiento_adopcion_acogimiento_discapacidad" },
        { fechaDevengo: "2025-10-01" },
        24_600n,
      ],
      [
        "Valenciana nacimiento, devengo 2025-06-01",
        v,
        {
          codigo: "valenciana_nacimiento_adopcion_guarda_acogimiento",
          personas: hijos(1),
        },
        { fechaDevengo: "2025-06-01" },
        60_000n,
      ],
      [
        "Valenciana mayor de 65, 65 años",
        v,
        { codigo: "valenciana_discapacidad_65" },
        {
          edadContribuyente: 65,
          discapacidadContribuyente: discapacidad33a64(),
        },
        19_700n,
      ],
      [
        "Valenciana múltiples, bases 30.000,00",
        v,
        { codigo: "valenciana_nacimiento_adopcion_multiples" },
        { baseLiquidableGeneralYAhorroCentimos: 3_000_000 },
        0n,
      ],
      [
        "Valenciana múltiples, bases 27.000,01",
        v,
        { codigo: "valenciana_nacimiento_adopcion_multiples" },
        { baseLiquidableGeneralYAhorroCentimos: 2_700_001 },
        24_600n,
      ],
      [
        "Fecha de devengo mal formada",
        "canarias",
        { codigo: "canarias_acogimiento_menores", personas: [{ dias: 30 }] },
        { fechaDevengo: "31/12/2025" },
        P,
      ],
      [
        "Fecha de devengo sin ceros",
        "asturias",
        cuidado,
        { fechaDevengo: "2025-3-1" },
        P,
      ],
    ]
    for (const [titulo, residencia, solicitud, hechos, esperado] of casos) {
      expect(derecho(residencia, solicitud, hechos), titulo).toBe(esperado)
    }
  })
})

describe("fichas mixtas de 2025: donativos", () => {
  const cuota = (centimos: number) => ({
    cuotaIntegraAutonomicaCentimos: centimos,
  })
  const bases = (centimos: number) => ({
    baseLiquidableGeneralYAhorroCentimos: centimos,
  })
  it("con tope en la cuota íntegra: Balears I+D+i, Canarias ecología y patrimonio, Castilla-La Mancha I+D+i y Cataluña", () => {
    const balears = {
      codigo: "balears_donaciones_investigacion_desarrollo_innovacion",
    }
    expect(
      derecho(
        "illes-balears",
        { ...balears, baseCentimos: 40_000 },
        cuota(100_000)
      )
    ).toBe(10_000n)
    expect(
      derecho(
        "illes-balears",
        { ...balears, baseCentimos: 80_000 },
        cuota(100_000)
      )
    ).toBe(15_000n)
    expect(
      derecho("illes-balears", {
        ...balears,
        baseCentimos: 80_000,
        titularesConDerecho: 2,
      })
    ).toBe(P)
    const ecologia = { codigo: "canarias_donaciones_finalidad_ecologica" }
    expect(
      derecho("canarias", { ...ecologia, baseCentimos: 50_000 }, cuota(200_000))
    ).toBe(5_000n)
    expect(
      derecho("canarias", { ...ecologia, baseCentimos: 200_000 }, cuota(80_000))
    ).toBe(8_000n)
    expect(
      derecho(
        "canarias",
        { ...ecologia, baseCentimos: 200_000 },
        cuota(300_000)
      )
    ).toBe(15_000n)
    const patrimonio = { codigo: "canarias_donaciones_patrimonio_historico" }
    expect(
      derecho(
        "canarias",
        { ...patrimonio, baseCentimos: 50_000 },
        cuota(200_000)
      )
    ).toBe(10_000n)
    expect(
      derecho(
        "canarias",
        { ...patrimonio, baseCentimos: 100_000 },
        cuota(80_000)
      )
    ).toBe(8_000n)
    expect(
      derecho(
        "canarias",
        { ...patrimonio, baseCentimos: 100_000 },
        cuota(300_000)
      )
    ).toBe(15_000n)
    const clm = { codigo: "clm_donaciones_idi_innovacion_empresarial" }
    expect(
      derecho(
        "castilla-la-mancha",
        { ...clm, baseCentimos: 40_000 },
        cuota(150_000)
      )
    ).toBe(6_000n)
    expect(
      derecho(
        "castilla-la-mancha",
        { ...clm, baseCentimos: 160_000 },
        cuota(150_000)
      )
    ).toBe(15_000n)
    const lengua = { codigo: "cataluna_donativos_lengua_catalana_occitana" }
    expect(
      derecho("catalunya", { ...lengua, baseCentimos: 60_000 }, cuota(150_000))
    ).toBe(9_000n)
    expect(
      derecho("catalunya", { ...lengua, baseCentimos: 200_000 }, cuota(150_000))
    ).toBe(15_000n)
    const ambiente = {
      codigo: "cataluna_donaciones_medio_ambiente_patrimonio_natural",
    }
    expect(
      derecho(
        "catalunya",
        { ...ambiente, baseCentimos: 30_000 },
        cuota(150_000)
      )
    ).toBe(4_500n)
    expect(
      derecho(
        "catalunya",
        { ...ambiente, baseCentimos: 100_000 },
        cuota(150_000)
      )
    ).toBe(7_500n)
  })

  it("con la base hasta el 10 % de las bases liquidables: Castilla-La Mancha, Madrid y Castilla y León", () => {
    const cooperacion = {
      codigo: "clm_donaciones_cooperacion_lucha_pobreza_discapacidad",
    }
    expect(
      derecho(
        "castilla-la-mancha",
        { ...cooperacion, baseCentimos: 40_000 },
        bases(1_000_000)
      )
    ).toBe(6_000n)
    expect(
      derecho(
        "castilla-la-mancha",
        { ...cooperacion, baseCentimos: 150_000 },
        bases(1_000_000)
      )
    ).toBe(15_000n)
    // El 10 % de las bases (1.000,034 €) no se redondea antes del 15 %: 150,0051 € → 150,01 €;
    // redondeado a 1.000,03 € daría 150,00 €.
    expect(
      derecho(
        "castilla-la-mancha",
        { ...cooperacion, baseCentimos: 150_000 },
        bases(1_000_034)
      )
    ).toBe(15_001n)
    expect(
      derecho("castilla-la-mancha", {
        codigo: "clm_donaciones_bienes_culturales_mecenazgo",
        baseCentimos: 250_000,
      })
    ).toBe(30_000n)
    const madrid = { codigo: "madrid_donativos_fundaciones_clubes_deportivos" }
    expect(derecho("madrid", { ...madrid, baseCentimos: 100_000 })).toBe(
      15_000n
    )
    expect(derecho("madrid", { ...madrid, baseCentimos: 300_000 })).toBe(
      30_000n
    )
    const idi = { codigo: "cyl_donaciones_idi" }
    expect(
      derecho(
        "castilla-y-leon",
        { ...idi, baseCentimos: 40_000 },
        bases(1_000_000)
      )
    ).toBe(6_000n)
    expect(
      derecho(
        "castilla-y-leon",
        { ...idi, baseCentimos: 120_000 },
        bases(1_000_000)
      )
    ).toBe(15_000n)
    const fundaciones = {
      codigo: "cyl_donaciones_fundaciones_patrimonio",
      baseCentimos: 80_000,
    }
    const renta = (biCentimos: number, autonomico = 555_000) => ({
      ...bi(biCentimos),
      ...bases(1_000_000),
      minimoPersonalFamiliarEstatalCentimos: 555_000,
      minimoPersonalFamiliarAutonomicoCentimos: autonomico,
    })
    expect(derecho("castilla-y-leon", fundaciones, renta(2_445_000))).toBe(
      12_000n
    )
    expect(derecho("castilla-y-leon", fundaciones, renta(2_445_001))).toBe(0n)
    expect(
      derecho("castilla-y-leon", fundaciones, renta(2_450_000, 565_000))
    ).toBe(R)
    // Art. 10.3.b: las bases del art. 9.a-f no pasan juntas del 10 % de las bases liquidables
    // (aquí 2.000 €). Por debajo cada ficha va sola; fundaciones solo cuenta si pasa la renta.
    const fundacionesEIdi = (fundacion: number, idi: number) => [
      {
        codigo: "cyl_donaciones_fundaciones_patrimonio",
        baseCentimos: fundacion,
      },
      { codigo: "cyl_donaciones_idi", baseCentimos: idi },
    ]
    const rentaBaja = {
      ...bi(2_055_000),
      minimoPersonalFamiliarEstatalCentimos: 555_000,
      minimoPersonalFamiliarAutonomicoCentimos: 555_000,
    }
    expect(
      varias("castilla-y-leon", fundacionesEIdi(30_000, 20_000), rentaBaja)
    ).toEqual([4_500n, 3_000n])
    expect(
      varias("castilla-y-leon", fundacionesEIdi(150_000, 100_000), rentaBaja)
    ).toBe(R)
    expect(
      varias("castilla-y-leon", fundacionesEIdi(150_000, 100_000))
    ).toEqual([0n, 15_000n])
    const recuperacionDeclarada = {
      codigo: "cyl_recuperacion_patrimonio_historico_cultural_natural",
      importeAcreditadoCentimos: 1_000,
      requisitosAcreditados: true,
    }
    expect(
      varias(
        "castilla-y-leon",
        [fundacionesEIdi(30_000, 0)[0]!, recuperacionDeclarada],
        rentaBaja
      )
    ).toBe(R)
    expect(
      varias("castilla-y-leon", [
        { codigo: "cyl_donaciones_idi", baseCentimos: 40_000 },
        {
          codigo: "cyl_recuperacion_patrimonio_historico_cultural_natural",
          importeAcreditadoCentimos: 1_000,
          requisitosAcreditados: true,
        },
      ])
    ).toBe(R)
  })

  it("Extremadura hasta 500 € y Murcia: 50 % de lo que no usó la deducción estatal y 15 % de los bienes", () => {
    const extremadura = {
      codigo: "extremadura_donaciones_entidades_culturales_deportistas",
    }
    expect(
      derecho("extremadura", { ...extremadura, baseCentimos: 100_000 })
    ).toBe(20_000n)
    expect(
      derecho("extremadura", { ...extremadura, baseCentimos: 250_000 })
    ).toBe(50_000n)
    expect(
      derecho("extremadura", { ...extremadura, baseCentimos: 400_000 })
    ).toBe(50_000n)
    const patrimonio = (baseEstatalMismaDonacionCentimos?: number) => ({
      codigo: "murcia_donativos_patrimonio_cultural_actividades",
      baseCentimos: 100_000,
      ...(baseEstatalMismaDonacionCentimos === undefined
        ? {}
        : { baseEstatalMismaDonacionCentimos }),
    })
    expect(derecho("murcia", patrimonio(0))).toBe(50_000n)
    expect(derecho("murcia", patrimonio(40_000))).toBe(30_000n)
    expect(derecho("murcia", patrimonio(100_000))).toBe(0n)
    expect(derecho("murcia", patrimonio(100_001))).toBe(P)
    expect(derecho("murcia", patrimonio())).toBe(R)
    expect(
      derecho("murcia", {
        codigo: "murcia_donativos_investigacion_biosanitaria",
        baseCentimos: 60_000,
        baseEstatalMismaDonacionCentimos: 25_000,
      })
    ).toBe(17_500n)
    expect(
      derecho("murcia", {
        codigo: "murcia_donaciones_bienes_patrimonio_cultural",
        baseCentimos: 200_000,
      })
    ).toBe(30_000n)
  })

  it("Comunitat Valenciana: escala de 20 % y 25 %, corte de 150 € antes del 1-6, límite del 30 % y concurrencias", () => {
    const v = "comunitat-valenciana"
    const ecologia = (baseCentimos: number) => ({
      codigo: "valenciana_donaciones_finalidad_ecologica",
      baseCentimos,
    })
    expect(derecho(v, ecologia(25_000))).toBe(5_000n)
    expect(derecho(v, ecologia(25_001))).toBe(5_000n)
    expect(derecho(v, ecologia(45_000))).toBe(10_000n)
    expect(derecho(v, ecologia(45_000), bases(100_000))).toBe(10_000n)
    expect(derecho(v, ecologia(25_000), { fechaDevengo: "2025-05-31" })).toBe(
      5_500n
    )
    expect(derecho(v, ecologia(25_000), { fechaDevengo: "2025-06-01" })).toBe(
      5_000n
    )
    const covid = (baseCentimos: number) => ({
      codigo: "valenciana_donaciones_covid_investigacion",
      baseCentimos,
    })
    expect(derecho(v, covid(15_000))).toBe(3_000n)
    expect(derecho(v, covid(25_000))).toBe(5_500n)
    expect(derecho(v, covid(55_000))).toBe(13_000n)
    expect(
      derecho(v, {
        codigo: "valenciana_donaciones_covid_gastos_crisis_sanitaria",
        baseCentimos: 115_000,
      })
    ).toBe(28_000n)
    const bienes = {
      codigo: "valenciana_donaciones_bienes_patrimonio_cultural",
      baseCentimos: 35_000,
    }
    expect(derecho(v, bienes)).toBe(7_500n)
    const conservacion = (baseCentimos: number) => ({
      codigo: "valenciana_donativos_conservacion_patrimonio_cultural",
      baseCentimos,
    })
    expect(derecho(v, conservacion(25_000), bases(100_000))).toBe(5_000n)
    expect(derecho(v, conservacion(50_000), bases(100_000))).toBe(6_250n)
    expect(
      derecho(v, conservacion(50_000), {
        ...bases(100_000),
        fechaDevengo: "2025-05-31",
      })
    ).toBe(6_750n)
    expect(
      derecho(
        v,
        {
          codigo: "valenciana_donaciones_lengua_valenciana",
          baseCentimos: 80_000,
        },
        bases(200_000)
      )
    ).toBe(13_750n)
    const lengua = (baseCentimos: number) => ({
      codigo: "valenciana_donaciones_lengua_valenciana",
      baseCentimos,
    })
    // El 30 % de las bases (300,018 €) no se redondea: 62,5045 € → 62,50 €; con 300,02 €, 62,51 €.
    expect(derecho(v, lengua(80_000), bases(100_006))).toBe(6_250n)
    // Bienes (q.1) y COVID-19 quedan fuera del límite del 30 %.
    expect(derecho(v, bienes, bases(10_000))).toBe(7_500n)
    expect(derecho(v, covid(55_000), bases(10_000))).toBe(13_000n)
    const declarada = (codigo: string) => ({
      codigo,
      importeAcreditadoCentimos: 1_000,
      requisitosAcreditados: true,
    })
    // Una escala para toda la letra q (q.1, q.2, q.3).
    expect(varias(v, [bienes, conservacion(10_000)])).toBe(R)
    expect(
      varias(v, [
        bienes,
        declarada("valenciana_conservacion_patrimonio_cultural_titulares"),
      ])
    ).toBe(R)
    // Límite conjunto del 30 % (q.2, q.3, r, s): por debajo cada una va sola (aquí 6.000 €).
    expect(varias(v, [conservacion(10_000), lengua(10_000)])).toEqual([
      2_000n,
      2_000n,
    ])
    expect(varias(v, [conservacion(400_000), lengua(300_000)])).toBe(R)
    expect(
      varias(v, [
        lengua(10_000),
        declarada(
          "valenciana_donaciones_cesiones_fines_culturales_cientificos_deportivos"
        ),
      ])
    ).toBe(R)
    expect(derecho(v, ecologia(25_000), { fechaDevengo: "2025-5-31" })).toBe(P)
    expect(derecho(v, ecologia(25_000), { fechaDevengo: "2024-12-31" })).toBe(P)
    expect(varias(v, [bienes, ecologia(25_000)])).toEqual([7_500n, 5_000n])
  })
})

describe("fichas mixtas de 2025: fechas de devengo y fronteras de los límites compartidos", () => {
  const declarada = (codigo: string) => ({
    codigo,
    importeAcreditadoCentimos: 1_000,
    requisitosAcreditados: true,
  })

  it("un hijo de 3 años con devengo el 31-12 da derecho; un día antes, importe declarado", () => {
    const tres = (codigo: string) => ({
      codigo,
      personas: [{ edad: 3, gastoCentimos: 300_000 }],
    })
    const aragon = tres("aragon_guarderia_menores_3")
    const clm = tres("clm_gastos_guarderia")
    expect(derecho("aragon", aragon, { fechaDevengo: "2025-12-31" })).toBe(
      12_500n
    )
    expect(
      derecho("castilla-la-mancha", clm, { fechaDevengo: "2025-12-31" })
    ).toBe(25_000n)
    expect(derecho("aragon", aragon, { fechaDevengo: "2025-12-30" })).toBe(R)
    expect(
      derecho("castilla-la-mancha", clm, { fechaDevengo: "2025-12-30" })
    ).toBe(R)
    expect(
      derecho(
        "asturias",
        {
          codigo: "asturias_centros_cero_tres",
          personas: [{ edad: 1, gastoCentimos: 100_000 }],
        },
        { fechaDevengo: "2025-12-30" }
      )
    ).toBe(R)
    expect(
      derecho(
        "asturias",
        {
          codigo: "asturias_cuidado_descendientes_hasta_25",
          personas: [{ edad: 10 }],
        },
        { fechaDevengo: "2025-12-30" }
      )
    ).toBe(R)
    expect(derecho("aragon", aragon, { fechaDevengo: "2025-02-30" })).toBe(P)
  })

  it("límites compartidos: la suma igual al límite calcula y una ficha sin base pide importe declarado", () => {
    // Castilla y León: el 10 % de 30.000 € de bases es justo la suma de las dos bases.
    expect(
      varias(
        "castilla-y-leon",
        [
          {
            codigo: "cyl_donaciones_fundaciones_patrimonio",
            baseCentimos: 200_000,
          },
          { codigo: "cyl_donaciones_idi", baseCentimos: 100_000 },
        ],
        {
          ...bi(2_055_000),
          minimoPersonalFamiliarEstatalCentimos: 555_000,
          minimoPersonalFamiliarAutonomicoCentimos: 555_000,
          baseLiquidableGeneralYAhorroCentimos: 3_000_000,
        }
      )
    ).toEqual([30_000n, 15_000n])
    const v = "comunitat-valenciana"
    const lengua = {
      codigo: "valenciana_donaciones_lengua_valenciana",
      baseCentimos: 20_000,
    }
    const conservacion = {
      codigo: "valenciana_donativos_conservacion_patrimonio_cultural",
      baseCentimos: 10_001,
    }
    // El 30 % de 1.000,06 € (300,018 €) cabe; el 10 % no cabría.
    expect(
      varias(v, [lengua, conservacion], {
        baseLiquidableGeneralYAhorroCentimos: 100_006,
      })
    ).toEqual([4_000n, 2_000n])
    const cesiones =
      "valenciana_donaciones_cesiones_fines_culturales_cientificos_deportivos"
    expect(varias(v, [lengua, { codigo: cesiones }])).toBe(R)
    expect(varias(v, [conservacion, declarada(cesiones)])).toBe(R)
    expect(
      varias(v, [
        conservacion,
        declarada("valenciana_donaciones_bienes_patrimonio_cultural"),
      ])
    ).toBe(R)
  })

  it("Andalucía asistencia con BI mayor de 80.000 € dice que no hay parte fija", () => {
    const r = evaluar(
      "andalucia",
      {
        codigo: "andalucia_asistencia_personas_discapacidad",
        unidades: 2,
        baseCentimos: 100_000,
      },
      bi(8_000_001)
    )
    expect(r._tag === "Calculadas" && r.deducciones[0]!.operacion).toBe(
      "sin parte fija, con BI mayor de 80.000,00 €: min(20 % × 1000,00 €; 500,00 €) = 200,00 €"
    )
  })
})

describe("fichas mixtas de 2025: vivienda", () => {
  const I = "IncompatibilidadMutua"
  const edad = (edadContribuyente: number) => ({ edadContribuyente })
  const bases = (centimos: number) => ({
    baseLiquidableGeneralYAhorroCentimos: centimos,
  })
  const enteras = (n: number) =>
    Array.from({ length: n }, () => ({
      participacion: { numerador: 1, denominador: 1 },
    }))
  const cuotas = (...c: ReadonlyArray<readonly [number, number]>) =>
    c.map(([numerador, denominador]) => ({
      participacion: { numerador, denominador },
    }))

  it("Balears: gastos y primas del arrendador, traslado laboral, sostenibilidad y vivienda ocupada", () => {
    const otros = "balears_arrendador_vivienda_permanente_otros_gastos"
    expect(
      derecho(
        "illes-balears",
        { codigo: otros, baseCentimos: 400_000 },
        bi(5_280_000)
      )
    ).toBe(150_000n)
    expect(
      derecho(
        "illes-balears",
        { codigo: otros, baseCentimos: 400_000 },
        bi(5_280_001)
      )
    ).toBe(0n)
    expect(
      derecho("illes-balears", {
        codigo: otros,
        baseCentimos: 400_000,
        modalidad: { colectivoCualificado: true },
      })
    ).toBe(180_000n)
    expect(
      derecho("illes-balears", { codigo: otros, baseCentimos: 60_000 })
    ).toBe(30_000n)

    const primas = "balears_arrendador_vivienda_permanente_primas_seguro"
    expect(
      derecho("illes-balears", { codigo: primas, baseCentimos: 40_000 })
    ).toBe(30_000n)
    expect(
      derecho("illes-balears", { codigo: primas, baseCentimos: 80_000 })
    ).toBe(44_000n)
    expect(
      derecho(
        "illes-balears",
        { codigo: primas, baseCentimos: 40_000 },
        bi(5_280_001)
      )
    ).toBe(0n)

    const traslado = "balears_arrendamiento_traslado_laboral"
    expect(
      derecho(
        "illes-balears",
        { codigo: traslado, baseCentimos: 200_000 },
        bi(3_300_000)
      )
    ).toBe(30_000n)
    expect(
      derecho(
        "illes-balears",
        { codigo: traslado, baseCentimos: 200_000 },
        bi(3_300_001)
      )
    ).toBe(0n)
    expect(
      derecho("illes-balears", { codigo: traslado, baseCentimos: 400_000 })
    ).toBe(44_000n)

    const mejora = "balears_mejora_sostenibilidad_vivienda"
    expect(
      derecho("illes-balears", { codigo: mejora, baseCentimos: 600_000 })
    ).toBe(300_000n)
    expect(
      derecho("illes-balears", { codigo: mejora, baseCentimos: 1_200_000 })
    ).toBe(500_000n)
    expect(
      derecho(
        "illes-balears",
        { codigo: mejora, baseCentimos: 600_000 },
        bi(3_300_001)
      )
    ).toBe(0n)

    const ocupada =
      "balears_vivienda_ocupada_ilegalmente_suspension_lanzamiento"
    expect(
      derecho("illes-balears", { codigo: ocupada, baseCentimos: 100_000 })
    ).toBe(40_000n)
    expect(
      derecho("illes-balears", { codigo: ocupada, baseCentimos: 200_000 })
    ).toBe(50_000n)
    expect(
      derecho(
        "illes-balears",
        { codigo: ocupada, baseCentimos: 100_000 },
        { fechaDevengo: "2025-07-24" }
      )
    ).toBe(0n)
    expect(
      derecho(
        "illes-balears",
        { codigo: ocupada, baseCentimos: 100_000 },
        { fechaDevengo: "2025-07-25" }
      )
    ).toBe(40_000n)
  })

  it("Canarias arrendador: adecuación, primas de impago y puesta en el mercado, una sola por bien", () => {
    const c = "canarias"
    const adecuacion = "canarias_adecuacion_inmueble_arrendamiento"
    expect(derecho(c, { codigo: adecuacion, baseCentimos: 100_000 })).toBe(
      10_000n
    )
    expect(derecho(c, { codigo: adecuacion, baseCentimos: 300_000 })).toBe(
      15_000n
    )
    expect(
      derecho(c, { codigo: adecuacion, baseCentimos: 300_000, unidades: 2 })
    ).toBe(R)
    expect(
      derecho(c, {
        codigo: adecuacion,
        baseCentimos: 300_000,
        titularesConDerecho: 2,
      })
    ).toBe(R)

    const primas = "canarias_primas_seguro_impago_arrendamientos"
    expect(derecho(c, { codigo: primas, baseCentimos: 12_000 })).toBe(9_000n)
    expect(derecho(c, { codigo: primas, baseCentimos: 30_000 })).toBe(15_000n)
    expect(
      varias(c, [
        { codigo: adecuacion, baseCentimos: 100_000 },
        { codigo: primas, baseCentimos: 12_000 },
      ])
    ).toBe(R)

    const puesta = "canarias_puesta_viviendas_mercado_arrendamiento"
    expect(derecho(c, { codigo: puesta, inmuebles: enteras(1) })).toBe(100_000n)
    expect(
      derecho(c, { codigo: puesta, inmuebles: cuotas([1, 2], [3, 10]) })
    ).toBe(80_000n)
    expect(derecho(c, { codigo: puesta, inmuebles: enteras(6) })).toBe(500_000n)
    expect(
      derecho(c, {
        codigo: puesta,
        inmuebles: [...enteras(5), ...cuotas([1, 2])],
      })
    ).toBe(R)
    expect(
      derecho(c, { codigo: puesta, inmuebles: cuotas([1, 3], [2, 3], [1, 3]) })
    ).toBe(133_333n)
    expect(derecho(c, { codigo: puesta })).toBe(P)
    expect(derecho(c, { codigo: puesta, inmuebles: cuotas([0, 1]) })).toBe(P)
    expect(derecho(c, { codigo: puesta, inmuebles: cuotas([3, 2]) })).toBe(P)
    expect(
      varias(c, [
        { codigo: puesta, inmuebles: enteras(1) },
        {
          codigo: primas,
          baseCentimos: 12_000,
          importeAcreditadoCentimos: 9_000,
          requisitosAcreditados: true,
        },
      ])
    ).toBe(R)
  })

  it("Canarias inversión: 5 % o 3,5 % según la BI, medio punto más antes de los 40 y el 15 % de la cuota", () => {
    const c = "canarias"
    const codigo = "canarias_inversion_vivienda_habitual"
    const sol = { codigo, baseCentimos: 700_000 }
    expect(derecho(c, sol, bi(2_603_499))).toBe(30_000n)
    expect(derecho(c, sol, bi(2_603_500))).toBe(21_000n)
    expect(derecho(c, sol, bi(4_645_499))).toBe(21_000n)
    expect(derecho(c, sol, bi(4_645_500))).toBe(0n)
    expect(derecho(c, sol, { ...bi(2_603_500), ...edad(39) })).toBe(24_000n)
    expect(derecho(c, sol, edad(39))).toBe(33_000n)
    expect(derecho(c, sol, { cuotaIntegraAutonomicaCentimos: 100_000 })).toBe(
      15_000n
    )
    // `varias` no trae edad del contribuyente.
    expect(varias(c, [sol])).toBe(P)
    expect(
      varias(
        c,
        [
          sol,
          {
            codigo: "canarias_rehabilitacion_energetica_vivienda",
            importeAcreditadoCentimos: 10_000,
            requisitosAcreditados: true,
          },
        ],
        edad(40)
      )
    ).toBe(R)

    const dacion = "canarias_arrendamiento_dacion_pago"
    expect(
      derecho(c, { codigo: dacion, baseCentimos: 400_000 }, bi(4_645_500))
    ).toBe(100_000n)
    expect(
      derecho(c, { codigo: dacion, baseCentimos: 400_000 }, bi(4_645_501))
    ).toBe(0n)
    expect(derecho(c, { codigo: dacion, baseCentimos: 600_000 })).toBe(120_000n)
    expect(
      varias(c, [
        { codigo: dacion, baseCentimos: 400_000 },
        {
          codigo: "canarias_alquiler_vivienda_habitual",
          importeAcreditadoCentimos: 50_000,
          requisitosAcreditados: true,
        },
      ])
    ).toBe(R)
    // La vivienda entregada en dación es la habitual: con la inversión, el mismo bien.
    const conDacion = { codigo: dacion, baseCentimos: 400_000 }
    expect(varias(c, [sol, conDacion], edad(45))).toBe(R)
    expect(varias(c, [conDacion, sol], edad(45))).toBe(R)
    // Cada una mira a la otra también cuando la otra llega con importe declarado.
    const declarada = (codigo: string) => ({
      codigo,
      importeAcreditadoCentimos: 30_000,
      requisitosAcreditados: true,
    })
    expect(varias(c, [sol, declarada(dacion)], edad(45))).toBe(R)
    expect(varias(c, [conDacion, declarada(sol.codigo)], edad(45))).toBe(R)
  })

  it("Cantabria: alquiler en municipios en riesgo de despoblamiento y viviendas vacías por cuota", () => {
    const despoblamiento =
      "cantabria_arrendamiento_municipios_riesgo_despoblamiento"
    expect(
      derecho("cantabria", { codigo: despoblamiento, baseCentimos: 200_000 })
    ).toBe(40_000n)
    expect(
      derecho("cantabria", { codigo: despoblamiento, baseCentimos: 400_000 })
    ).toBe(60_000n)
    const vacias = "cantabria_arrendamiento_viviendas_vacias"
    expect(
      derecho("cantabria", {
        codigo: vacias,
        inmuebles: enteras(1),
        viviendasEnTitularidad: 3,
      })
    ).toBe(50_000n)
    expect(
      derecho("cantabria", {
        codigo: vacias,
        inmuebles: cuotas([1, 1], [1, 4]),
        viviendasEnTitularidad: 2,
      })
    ).toBe(62_500n)
    // Tres vacías arrendadas y la habitual: cuatro viviendas, sin derecho (pág. 237).
    expect(
      derecho("cantabria", {
        codigo: vacias,
        inmuebles: enteras(3),
        viviendasEnTitularidad: 4,
      })
    ).toBe(0n)
    // Más arrendadas que el tope: sin derecho sin pedir el total.
    expect(
      derecho("cantabria", { codigo: vacias, inmuebles: enteras(4) })
    ).toBe(0n)
    expect(
      derecho("cantabria", { codigo: vacias, inmuebles: enteras(1) })
    ).toBe(P)
    expect(
      derecho("cantabria", {
        codigo: vacias,
        inmuebles: enteras(2),
        viviendasEnTitularidad: 1,
      })
    ).toBe(P)
  })

  it("Castilla-La Mancha alquiler: BI menos el mínimo por descendientes hasta 12.500 € y límite por días y titulares", () => {
    const clm = "castilla-la-mancha"
    const dacion = "clm_arrendamiento_dacion_pago"
    const sol = { codigo: dacion, baseCentimos: 400_000, diasContrato: 365 }
    expect(derecho(clm, sol, bi(1_250_000))).toBe(50_000n)
    expect(
      derecho(clm, { ...sol, titularesConDerecho: 2 }, bi(1_250_000))
    ).toBe(25_000n)
    expect(
      derecho(
        clm,
        { ...sol, diasContrato: 73, titularesConDerecho: 2 },
        bi(1_250_000)
      )
    ).toBe(5_000n)
    expect(derecho(clm, { ...sol, baseCentimos: 100_000 }, bi(1_250_000))).toBe(
      15_000n
    )
    expect(
      derecho(
        clm,
        { ...sol, diasContrato: 181 },
        { ...bi(1_250_000), fechaDevengo: "2025-06-30" }
      )
    ).toBe(50_000n)
    // Con la 0514 decide ella, aunque la 0520 deje la BI por debajo.
    const conDescendientes = (centimos: number) => ({
      ...bi(1_500_000),
      minimoPersonalFamiliarAutonomicoCentimos: 800_000,
      minimoDescendientesAutonomicoCentimos: centimos,
    })
    expect(derecho(clm, sol, conDescendientes(250_000))).toBe(50_000n)
    expect(derecho(clm, sol, conDescendientes(249_999))).toBe(0n)
    // Sin la 0514, que no pasa de la 0520: BI − 0520 por encima de 12.500 € deja sin derecho.
    expect(
      derecho(clm, sol, {
        ...bi(1_500_000),
        minimoPersonalFamiliarAutonomicoCentimos: 200_000,
      })
    ).toBe(0n)
    expect(
      derecho(clm, sol, {
        ...bi(1_500_000),
        minimoPersonalFamiliarAutonomicoCentimos: 300_000,
      })
    ).toBe(R)
    expect(
      derecho(clm, { codigo: dacion, baseCentimos: 400_000 }, bi(1_250_000))
    ).toBe(P)
    expect(derecho(clm, { ...sol, diasContrato: 366 }, bi(1_250_000))).toBe(P)
    for (const codigo of [
      "clm_arrendamiento_familias_numerosas",
      "clm_arrendamiento_familias_monoparentales",
    ]) {
      expect(derecho(clm, { ...sol, codigo }, bi(1_250_000))).toBe(50_000n)
    }
    // Discapacidad del contribuyente de al menos el 65 % (pág. 259).
    const discapacidad = {
      ...sol,
      codigo: "clm_arrendamiento_personas_discapacidad",
    }
    expect(
      derecho(clm, discapacidad, {
        ...bi(1_250_000),
        discapacidadContribuyente: discapacidad65,
      })
    ).toBe(50_000n)
    expect(derecho(clm, discapacidad, bi(1_250_000))).toBe(0n)
    expect(
      derecho(clm, discapacidad, {
        ...bi(1_250_000),
        discapacidadContribuyente: discapacidad33a64(),
      })
    ).toBe(0n)
    expect(varias(clm, [discapacidad], bi(1_250_000))).toBe(P)

    const jovenes = "clm_arrendamiento_menores_36"
    const joven = { codigo: jovenes, baseCentimos: 400_000 }
    expect(derecho(clm, joven, { ...bi(1_250_000), ...edad(35) })).toBe(50_000n)
    expect(
      derecho(
        clm,
        { ...joven, modalidad: { municipioCualificado: true } },
        { ...bi(1_250_000), ...edad(35) }
      )
    ).toBe(61_200n)
    expect(
      derecho(
        clm,
        { ...joven, baseCentimos: 200_000 },
        { ...bi(1_250_000), ...edad(35) }
      )
    ).toBe(30_000n)
    expect(derecho(clm, joven, { ...bi(1_250_001), ...edad(35) })).toBe(0n)
    expect(derecho(clm, joven, { ...bi(1_250_000), ...edad(36) })).toBe(0n)
  })

  it("Castilla-La Mancha: cuenta para la primera vivienda e intereses de menores de 40 años", () => {
    const clm = "castilla-la-mancha"
    const ahorro = "clm_ahorro_inversion_primera_vivienda"
    const cuenta = { codigo: ahorro, baseCentimos: 600_000 }
    expect(derecho(clm, cuenta, { ...bi(2_700_000), ...edad(36) })).toBe(
      75_000n
    )
    expect(derecho(clm, cuenta, { ...bi(2_700_001), ...edad(36) })).toBe(0n)
    expect(derecho(clm, { ...cuenta, baseCentimos: 200_000 }, edad(30))).toBe(
      30_000n
    )
    expect(derecho(clm, cuenta, edad(37))).toBe(0n)
    expect(
      derecho(clm, cuenta, { ...edad(36), fechaDevengo: "2025-06-30" })
    ).toBe(R)

    const intereses = "clm_intereses_primera_vivienda_menores_40"
    const sol = { codigo: intereses, baseCentimos: 18_000 }
    expect(derecho(clm, sol, { ...bi(1_250_000), ...edad(39) })).toBe(15_000n)
    expect(derecho(clm, sol, { ...bi(1_250_001), ...edad(39) })).toBe(10_000n)
    expect(derecho(clm, sol, { ...bi(2_700_000), ...edad(39) })).toBe(10_000n)
    expect(derecho(clm, sol, { ...bi(2_700_001), ...edad(39) })).toBe(0n)
    expect(derecho(clm, { ...sol, baseCentimos: 6_000 }, edad(39))).toBe(6_000n)
    expect(derecho(clm, sol, edad(40))).toBe(0n)
    expect(
      varias(
        clm,
        [
          sol,
          {
            codigo: "clm_adquisicion_rehabilitacion_vivienda_zonas_rurales",
            importeAcreditadoCentimos: 30_000,
            requisitosAcreditados: true,
          },
        ],
        edad(39)
      )
    ).toBe(I)
  })

  it("Castilla y León y Extremadura: rehabilitación rural para alquilar, viviendas vacías, alquiler e intereses de jóvenes", () => {
    const rehabilitacion = "cyl_rehabilitacion_viviendas_medio_rural_alquiler"
    expect(
      derecho("castilla-y-leon", {
        codigo: rehabilitacion,
        baseCentimos: 2_400_000,
      })
    ).toBe(300_000n)
    expect(
      derecho("castilla-y-leon", {
        codigo: rehabilitacion,
        baseCentimos: 800_000,
      })
    ).toBe(120_000n)

    const ex = "extremadura"
    const vacias = "extremadura_arrendadores_viviendas_vacias"
    const vacia = { codigo: vacias, viviendasEnTitularidad: 3 }
    expect(derecho(ex, { ...vacia, baseCentimos: 90_000 })).toBe(90_000n)
    expect(derecho(ex, { ...vacia, baseCentimos: 200_000 })).toBe(120_000n)
    expect(derecho(ex, { ...vacia, baseCentimos: -50_000 })).toBe(P)
    expect(
      derecho(ex, { ...vacia, baseCentimos: 90_000, viviendasEnTitularidad: 4 })
    ).toBe(0n)
    expect(derecho(ex, { codigo: vacias, baseCentimos: 90_000 })).toBe(P)
    expect(
      derecho(ex, { ...vacia, baseCentimos: 90_000, viviendasEnTitularidad: 0 })
    ).toBe(P)

    const alquiler = "extremadura_arrendamiento_vivienda_habitual"
    const sol = { codigo: alquiler, baseCentimos: 500_000 }
    expect(derecho(ex, sol, bi(2_800_000))).toBe(100_000n)
    expect(derecho(ex, sol, bi(2_800_001))).toBe(0n)
    expect(
      derecho(
        ex,
        {
          ...sol,
          titularesConDerecho: 2,
          modalidad: {
            municipioCualificado: true,
            categoriaFamiliaNumerosa: "general",
          },
        },
        bi(4_000_000)
      )
    ).toBe(75_000n)
    expect(
      derecho(
        ex,
        { ...sol, modalidad: { municipioCualificado: true } },
        bi(4_000_000)
      )
    ).toBe(R)
    expect(
      derecho(
        ex,
        { ...sol, modalidad: { categoriaFamiliaNumerosa: "general" } },
        bi(4_000_000)
      )
    ).toBe(0n)
    expect(
      derecho(ex, {
        codigo: alquiler,
        baseCentimos: 100_000,
        titularesConDerecho: 2,
      })
    ).toBe(30_000n)
    // Sin derecho a deducción alguna por inversión en vivienda habitual el mismo año (pág. 344).
    for (const inversion of [
      "extremadura_vivienda_jovenes_victimas_terrorismo",
      "extremadura_vivienda_zonas_rurales",
      "extremadura_intereses_vivienda_jovenes",
    ]) {
      expect(
        varias(
          ex,
          [
            sol,
            {
              codigo: inversion,
              importeAcreditadoCentimos: 40_000,
              requisitosAcreditados: true,
            },
          ],
          edad(30)
        )
      ).toBe(I)
    }

    const intereses = "extremadura_intereses_vivienda_jovenes"
    const joven = { codigo: intereses, baseCentimos: 120_000 }
    expect(derecho(ex, joven, { ...bi(2_800_000), ...edad(35) })).toBe(25_000n)
    expect(derecho(ex, joven, { ...bi(2_800_001), ...edad(35) })).toBe(0n)
    expect(derecho(ex, { ...joven, baseCentimos: 40_000 }, edad(35))).toBe(
      10_000n
    )
    expect(derecho(ex, joven, edad(36))).toBe(0n)
    expect(
      varias(
        ex,
        [
          joven,
          {
            codigo: "extremadura_vivienda_zonas_rurales",
            importeAcreditadoCentimos: 40_000,
            requisitosAcreditados: true,
          },
        ],
        edad(35)
      )
    ).toBe(I)
  })

  it("Madrid y La Rioja: viviendas vacías, gastos del arrendador, intereses de menores de 30 y pequeños municipios", () => {
    const vacias = "madrid_arrendamiento_viviendas_vacias"
    const vacia = { codigo: vacias, viviendasEnTitularidad: 5 }
    expect(derecho("madrid", { ...vacia, inmuebles: enteras(1) })).toBe(
      100_000n
    )
    expect(
      derecho("madrid", { ...vacia, inmuebles: cuotas([1, 2], [1, 4]) })
    ).toBe(75_000n)
    // Cinco vacías arrendadas y la habitual: seis inmuebles, sin derecho (pág. 412).
    expect(
      derecho("madrid", {
        ...vacia,
        inmuebles: enteras(5),
        viviendasEnTitularidad: 6,
      })
    ).toBe(0n)
    expect(derecho("madrid", { codigo: vacias, inmuebles: enteras(1) })).toBe(P)
    expect(derecho("madrid", { codigo: vacias, inmuebles: enteras(6) })).toBe(
      0n
    )

    const gastos = "madrid_gastos_arrendamiento_viviendas"
    expect(derecho("madrid", { codigo: gastos, baseCentimos: 60_000 })).toBe(
      6_000n
    )
    expect(derecho("madrid", { codigo: gastos, baseCentimos: 154_650 })).toBe(
      15_465n
    )
    expect(derecho("madrid", { codigo: gastos, baseCentimos: 200_000 })).toBe(
      15_465n
    )

    const intereses = "madrid_intereses_vivienda_jovenes_menores_30"
    expect(
      derecho("madrid", { codigo: intereses, baseCentimos: 500_000 }, edad(29))
    ).toBe(103_100n)
    expect(
      derecho("madrid", { codigo: intereses, baseCentimos: 120_000 }, edad(30))
    ).toBe(30_000n)
    expect(
      derecho("madrid", { codigo: intereses, baseCentimos: 120_000 }, edad(31))
    ).toBe(0n)
    // Con 30 años y devengo anticipado pudo cumplirlos en 2024.
    expect(
      derecho(
        "madrid",
        { codigo: intereses, baseCentimos: 120_000 },
        { ...edad(30), fechaDevengo: "2025-03-15" }
      )
    ).toBe(R)
    expect(
      derecho(
        "madrid",
        { codigo: intereses, baseCentimos: 120_000 },
        { ...edad(30), fechaDevengo: "2025-12-30" }
      )
    ).toBe(R)
    expect(
      derecho(
        "madrid",
        { codigo: intereses, baseCentimos: 120_000 },
        { ...edad(30), fechaDevengo: "2025-12-31" }
      )
    ).toBe(30_000n)
    expect(
      derecho(
        "madrid",
        { codigo: intereses, baseCentimos: 120_000 },
        { ...edad(29), fechaDevengo: "2025-03-15" }
      )
    ).toBe(30_000n)

    const rioja = "rioja_vivienda_habitual_pequenos_municipios"
    expect(derecho("la-rioja", { codigo: rioja, baseCentimos: 400_000 })).toBe(
      20_000n
    )
    expect(
      derecho("la-rioja", { codigo: rioja, baseCentimos: 1_000_000 })
    ).toBe(45_200n)
    expect(
      varias("la-rioja", [
        { codigo: rioja, baseCentimos: 400_000 },
        {
          codigo: "rioja_paliar_subida_intereses_hipotecarios",
          importeAcreditadoCentimos: 15_000,
          requisitosAcreditados: true,
        },
      ])
    ).toBe(I)
    expect(
      varias("la-rioja", [
        {
          codigo: "rioja_inversion_vivienda_jovenes_menores_36",
          importeAcreditadoCentimos: 30_000,
          requisitosAcreditados: true,
        },
        {
          codigo: "rioja_paliar_subida_intereses_hipotecarios",
          importeAcreditadoCentimos: 15_000,
          requisitosAcreditados: true,
        },
      ])
    ).toBe(I)
  })

  it("Comunitat Valenciana: arrendador a precio de referencia, alquiler por trabajo y vivienda de jóvenes o con discapacidad", () => {
    const v = "comunitat-valenciana"
    const referencia = "valenciana_arrendador_renta_precio_referencia"
    expect(derecho(v, { codigo: referencia, baseCentimos: 200_000 })).toBe(
      10_000n
    )
    expect(derecho(v, { codigo: referencia, baseCentimos: 500_000 })).toBe(
      16_500n
    )

    const actividad = "valenciana_arrendamiento_actividad_distinto_municipio"
    const sol = { codigo: actividad, baseCentimos: 300_000, diasContrato: 365 }
    expect(derecho(v, sol, bases(2_700_000))).toBe(22_400n)
    expect(derecho(v, sol, bases(2_700_001))).toBe(22_400n)
    expect(derecho(v, sol, bases(2_850_000))).toBe(11_200n)
    expect(derecho(v, { ...sol, baseCentimos: 50_000 }, bases(2_850_000))).toBe(
      5_000n
    )
    expect(derecho(v, sol, bases(3_000_000))).toBe(0n)
    expect(derecho(v, sol, bases(3_000_001))).toBe(0n)
    expect(
      derecho(v, { ...sol, diasContrato: 73, titularesConDerecho: 2 })
    ).toBe(2_240n)
    expect(derecho(v, { codigo: actividad, baseCentimos: 300_000 })).toBe(P)

    const jovenes = "valenciana_primera_vivienda_menores_35"
    const compra = { codigo: jovenes, baseCentimos: 2_000_000 }
    expect(derecho(v, compra, { ...bases(2_700_000), ...edad(35) })).toBe(
      100_000n
    )
    expect(derecho(v, compra, { ...bases(2_700_001), ...edad(35) })).toBe(
      100_000n
    )
    expect(derecho(v, compra, { ...bases(2_850_000), ...edad(35) })).toBe(
      50_000n
    )
    expect(derecho(v, compra, { ...bases(3_000_000), ...edad(35) })).toBe(0n)
    expect(derecho(v, compra, edad(36))).toBe(0n)

    const discapacidad = "valenciana_vivienda_discapacidad"
    const vivienda = { codigo: discapacidad, baseCentimos: 2_000_000 }
    const con65 = { discapacidadContribuyente: discapacidad65 }
    expect(derecho(v, vivienda, { ...bases(2_700_000), ...con65 })).toBe(
      100_000n
    )
    expect(derecho(v, vivienda, { ...bases(2_850_000), ...con65 })).toBe(
      50_000n
    )
    expect(
      derecho(v, vivienda, { discapacidadContribuyente: discapacidad33a64() })
    ).toBe(0n)
    expect(
      derecho(
        v,
        { ...vivienda, modalidad: { colectivoCualificado: true } },
        { discapacidadContribuyente: discapacidad33a64() }
      )
    ).toBe(100_000n)
    expect(derecho(v, vivienda)).toBe(0n)
  })
})

const catalogo = await Effect.runPromise(
  CatalogoNormativo.asEffect().pipe(Effect.provide(CatalogoNormativo.layer))
)

const conRenta = (
  residencia: Residencia,
  rendimientoNetoCentimos: number,
  cambios: Partial<HechosCorte1> = {}
): HechosCorte1 => ({
  ejercicio: 2025,
  residencia,
  devengo: DEVENGO_ORDINARIO,
  contribuyente: { edad: 40, discapacidad: sinDiscapacidad },
  trabajo: null,
  capitalInmobiliario: [
    {
      _tag: "Neto",
      rendimientoNetoCentimos,
      irregularConReduccionCentimos: 0,
      obtenidoEnCeutaMelilla: false,
    },
  ],
  capitalMobiliario: [],
  transmisiones: [],
  gananciasNoTransmision: [],
  saldosPendientesGananciasAhorro: [],
  descendientes: [],
  ascendientes: [],
  aportacionesPrevisionSocialCentimos: 0,
  anualidadesAlimentosHijos: null,
  ceutaMelilla: null,
  ...cambios,
})

const liquidar = (hechos: HechosCorte1) =>
  liquidarCorte1(hechos).pipe(
    Effect.provideService(CatalogoNormativo, catalogo)
  )

const nacido2025 = {
  edad: 0,
  discapacidad: sinDiscapacidad,
  rentasAnualesExcluidasExentasCentimos: 0,
  rentasBrutasAnualesCentimos: 0,
  presentaDeclaracionConRentasSuperioresA1800: false,
  titulares: 2,
  convive: true,
  fallecidoEnElEjercicio: false,
  adopcionOAcogimiento: null,
  fechaNacimiento: null,
} as const

describe("fichas mixtas de 2025: otros conceptos", () => {
  const edad = (edadContribuyente: number) => ({ edadContribuyente })
  const cuota = (centimos: number) => ({
    cuotaIntegraAutonomicaCentimos: centimos,
  })
  const bases = (centimos: number) => ({
    baseLiquidableGeneralYAhorroCentimos: centimos,
  })
  const cualificada = { colectivoCualificado: true }
  /** Derechos de una ficha de porcentaje con tope para cada base. */
  const tabla = (
    residencia: Residencia,
    codigo: string,
    casos: ReadonlyArray<readonly [number, bigint]>,
    extra: Partial<SolicitudDeduccionAutonomica2025> = {}
  ) =>
    casos.map(([baseCentimos]) =>
      derecho(residencia, { codigo, baseCentimos, ...extra })
    )
  const esperados = (casos: ReadonlyArray<readonly [number, bigint]>) =>
    casos.map(([, esperado]) => esperado)

  it("inversiones en entidades: porcentaje y tope de cada clase", () => {
    const fichas: ReadonlyArray<
      readonly [
        Residencia,
        string,
        ReadonlyArray<readonly [number, bigint]>,
        ReadonlyArray<readonly [number, bigint]>,
      ]
    > = [
      [
        "canarias",
        "canarias_inversion_entidades_nuevas_reciente_creacion",
        [
          [1_000_000, 200_000n],
          [2_000_000, 400_000n],
          [3_000_000, 400_000n],
        ],
        [
          [1_000_000, 300_000n],
          [2_500_000, 600_000n],
        ],
      ],
      [
        "catalunya",
        "cataluna_angel_inversor",
        [
          [1_000_000, 400_000n],
          [4_000_000, 1_200_000n],
        ],
        [
          [1_000_000, 500_000n],
          [2_400_000, 1_200_000n],
          [3_000_000, 1_200_000n],
        ],
      ],
      [
        "galicia",
        "galicia_inversion_entidades_nuevas_reciente_creacion",
        [
          [1_000_000, 300_000n],
          [2_500_000, 600_000n],
        ],
        [
          [1_000_000, 450_000n],
          [2_500_000, 900_000n],
        ],
      ],
      [
        "madrid",
        "madrid_inversion_entidades_nuevas_reciente_creacion",
        [
          [1_000_000, 400_000n],
          [3_000_000, 927_900n],
        ],
        [
          [2_000_000, 1_000_000n],
          [3_000_000, 1_237_200n],
        ],
      ],
    ]
    for (const [residencia, codigo, ordinaria, especial] of fichas) {
      expect(tabla(residencia, codigo, ordinaria)).toEqual(esperados(ordinaria))
      expect(
        tabla(residencia, codigo, especial, { modalidad: cualificada })
      ).toEqual(esperados(especial))
    }
    const simples: ReadonlyArray<
      readonly [Residencia, string, ReadonlyArray<readonly [number, bigint]>]
    > = [
      [
        "cantabria",
        "cantabria_inversion_entidades_nuevas_reciente_creacion",
        [
          [400_000, 60_000n],
          [800_000, 100_000n],
        ],
      ],
      [
        "cantabria",
        "cantabria_inversiones_nuevos_contribuyentes_extranjero",
        [[2_000_000, 400_000n]],
      ],
      [
        "castilla-la-mancha",
        "clm_inversion_acciones_participaciones_mercantiles",
        [
          [1_000_000, 200_000n],
          [3_000_000, 400_000n],
        ],
      ],
      [
        "castilla-la-mancha",
        "clm_inversion_economia_social",
        [
          [500_000, 100_000n],
          [4_000_000, 400_000n],
        ],
      ],
      [
        "extremadura",
        "extremadura_inversion_acciones_participaciones_mercantiles",
        [
          [500_000, 100_000n],
          [2_500_000, 400_000n],
        ],
      ],
      [
        "galicia",
        "galicia_inversion_empresas_agrarias",
        [
          [5_000_000, 1_000_000n],
          [12_000_000, 2_000_000n],
        ],
      ],
      [
        "madrid",
        "madrid_inversiones_mercado_alternativo_bursatil",
        [
          [1_000_000, 200_000n],
          [5_155_000, 1_031_000n],
          [6_000_000, 1_031_000n],
        ],
      ],
      [
        "murcia",
        "murcia_inversion_economia_social",
        [
          [1_000_000, 200_000n],
          [2_500_000, 400_000n],
        ],
      ],
      [
        "murcia",
        "murcia_inversion_entidades_nuevas_reciente_creacion",
        [
          [800_000, 160_000n],
          [4_000_000, 400_000n],
        ],
      ],
      [
        "murcia",
        "murcia_inversion_mab",
        [
          [1_000_000, 200_000n],
          [6_000_000, 1_000_000n],
        ],
      ],
    ]
    for (const [residencia, codigo, casos] of simples) {
      expect(tabla(residencia, codigo, casos)).toEqual(esperados(casos))
    }
    // La base es la parte del contribuyente: no se reparte entre titulares.
    expect(
      derecho("murcia", {
        codigo: "murcia_inversion_mab",
        baseCentimos: 1_000_000,
        titularesConDerecho: 2,
      })
    ).toBe(P)
  })

  it("gastos con porcentaje, base máxima y tope", () => {
    const fichas: ReadonlyArray<
      readonly [Residencia, string, ReadonlyArray<readonly [number, bigint]>]
    > = [
      [
        "illes-balears",
        "balears_entidades_tercer_sector",
        [
          [10_000, 2_500n],
          [16_500, 4_125n],
          [20_000, 4_125n],
        ],
      ],
      [
        "canarias",
        "canarias_cuotas_seguridad_social_empleados_hogar",
        [
          [100_000, 20_000n],
          [300_000, 50_000n],
        ],
      ],
      [
        "galicia",
        "galicia_climatizacion_agua_caliente_renovables",
        [
          [200_000, 10_000n],
          [600_000, 28_000n],
        ],
      ],
      [
        "madrid",
        "madrid_intereses_estudios_grado_master_doctorado",
        [[150_000, 150_000n]],
      ],
      [
        "murcia",
        "murcia_cristales_lentes_soluciones_limpieza",
        [
          [20_000, 6_000n],
          [40_000, 10_000n],
        ],
      ],
      [
        "murcia",
        "murcia_dispositivos_ahorro_agua",
        [
          [10_000, 2_000n],
          [30_000, 6_000n],
          [40_000, 6_000n],
        ],
      ],
      [
        "murcia",
        "murcia_enfermedades_raras",
        [
          [10_000, 10_000n],
          [50_000, 30_000n],
        ],
      ],
      [
        "la-rioja",
        "rioja_cantidades_patrimonio_historico",
        [
          [200_000, 30_000n],
          [400_000, 50_000n],
        ],
      ],
      [
        "la-rioja",
        "rioja_cuotas_organizaciones_profesionales_agrarias",
        [
          [6_000, 6_000n],
          [15_000, 10_000n],
        ],
      ],
    ]
    for (const [residencia, codigo, casos] of fichas) {
      expect(tabla(residencia, codigo, casos)).toEqual(esperados(casos))
    }

    const aldeas = "galicia_aldeas_modelo"
    expect(derecho("galicia", { codigo: aldeas, baseCentimos: 300_000 })).toBe(
      45_000n
    )
    expect(
      derecho("galicia", { codigo: aldeas, baseCentimos: 1_200_000 })
    ).toBe(67_500n)
    expect(
      derecho("galicia", {
        codigo: aldeas,
        baseCentimos: 1_200_000,
        modalidad: cualificada,
      })
    ).toBe(135_000n)

    // Balears lengua catalana: 15 % hasta el 10 % de la cuota íntegra autonómica.
    const lengua = "balears_fomento_lengua_catalana"
    expect(
      derecho(
        "illes-balears",
        { codigo: lengua, baseCentimos: 40_000 },
        cuota(100_000)
      )
    ).toBe(6_000n)
    expect(
      derecho(
        "illes-balears",
        { codigo: lengua, baseCentimos: 80_000 },
        cuota(100_000)
      )
    ).toBe(10_000n)
  })

  it("gastos comunes: el reparto entre titulares del importe y del tope, o solo del tope", () => {
    const tecnologias = "galicia_nuevas_tecnologias_hogares"
    expect(
      derecho("galicia", { codigo: tecnologias, baseCentimos: 20_000 })
    ).toBe(6_000n)
    expect(
      derecho("galicia", { codigo: tecnologias, baseCentimos: 40_000 })
    ).toBe(10_000n)
    expect(
      derecho("galicia", {
        codigo: tecnologias,
        baseCentimos: 40_000,
        titularesConDerecho: 2,
      })
    ).toBe(5_000n)
    expect(
      derecho("galicia", {
        codigo: tecnologias,
        baseCentimos: 20_000,
        titularesConDerecho: 2,
      })
    ).toBe(3_000n)
    // 30 % × 100,05 € / 2 = 15,0075 €: se redondea una vez, al céntimo más próximo.
    expect(
      derecho("galicia", {
        codigo: tecnologias,
        baseCentimos: 10_005,
        titularesConDerecho: 2,
      })
    ).toBe(1_501n)

    const ela = "rioja_enfermos_ela"
    expect(derecho("la-rioja", { codigo: ela, baseCentimos: 100_000 })).toBe(
      50_000n
    )
    expect(derecho("la-rioja", { codigo: ela, baseCentimos: 500_000 })).toBe(
      200_000n
    )
    expect(
      derecho("la-rioja", {
        codigo: ela,
        baseCentimos: 500_000,
        titularesConDerecho: 2,
      })
    ).toBe(100_000n)
    expect(
      derecho("la-rioja", {
        codigo: ela,
        baseCentimos: 300_000,
        titularesConDerecho: 2,
      })
    ).toBe(75_000n)
    // 500 € / 3 = 166,666… €.
    expect(
      derecho("la-rioja", {
        codigo: ela,
        baseCentimos: 100_000,
        titularesConDerecho: 3,
      })
    ).toBe(16_667n)

    // Murcia: el pago es el propio y solo el tope de 300 € se reparte.
    const internet = "murcia_acceso_internet"
    expect(derecho("murcia", { codigo: internet, baseCentimos: 50_000 })).toBe(
      15_000n
    )
    expect(derecho("murcia", { codigo: internet, baseCentimos: 120_000 })).toBe(
      30_000n
    )
    expect(
      derecho("murcia", {
        codigo: internet,
        baseCentimos: 70_000,
        titularesConDerecho: 2,
      })
    ).toBe(15_000n)
    expect(
      derecho("murcia", {
        codigo: internet,
        baseCentimos: 40_000,
        titularesConDerecho: 2,
      })
    ).toBe(12_000n)
    // 300 € / 7 = 42,857… €.
    expect(
      derecho("murcia", {
        codigo: internet,
        baseCentimos: 100_000,
        titularesConDerecho: 7,
      })
    ).toBe(4_286n)
  })

  it("límites de renta y de edad", () => {
    const autoocupacion = { codigo: "balears_fomento_autoocupacion" }
    expect(derecho("illes-balears", autoocupacion, bi(3_300_000))).toBe(
      100_000n
    )
    expect(derecho("illes-balears", autoocupacion, bi(3_300_001))).toBe(0n)
    // Fallece el año del alta (pág. 164).
    expect(
      derecho("illes-balears", autoocupacion, { fechaDevengo: "2025-07-24" })
    ).toBe(0n)
    expect(
      derecho("illes-balears", autoocupacion, { fechaDevengo: "2025-12-31" })
    ).toBe(100_000n)

    const veterinarios = {
      codigo: "clm_controles_veterinarios_perros_asistencia",
      baseCentimos: 20_000,
    }
    expect(derecho("castilla-la-mancha", veterinarios, bi(2_700_000))).toBe(
      6_000n
    )
    expect(derecho("castilla-la-mancha", veterinarios, bi(2_700_001))).toBe(0n)
    expect(
      derecho("castilla-la-mancha", { ...veterinarios, baseCentimos: 50_000 })
    ).toBe(10_000n)

    const deporte = {
      codigo: "murcia_deporte_actividades_saludables",
      baseCentimos: 20_000,
    }
    expect(derecho("murcia", deporte, { ...bi(2_500_000), ...edad(64) })).toBe(
      6_000n
    )
    expect(derecho("murcia", deporte, { ...bi(2_500_001), ...edad(64) })).toBe(
      0n
    )
    expect(derecho("murcia", deporte, edad(65))).toBe(15_000n)
    expect(
      derecho("murcia", { ...deporte, baseCentimos: 10_000 }, edad(65))
    ).toBe(10_000n)
    expect(varias("murcia", [deporte])).toBe(P)

    const autoempleo = { codigo: "madrid_autoempleo_jovenes_menores_35" }
    expect(derecho("madrid", autoempleo, edad(34))).toBe(103_100n)
    expect(derecho("madrid", autoempleo, edad(35))).toBe(0n)

    const cambio = {
      codigo: "madrid_cambio_residencia_municipio_despoblacion",
      modalidad: {
        unidadFamiliar: {
          miembros: 2,
          basesImponiblesRestoCentimos: 3_186_000,
        },
      },
    }
    expect(derecho("madrid", cambio, { ...bi(3_000_000), ...edad(34) })).toBe(
      100_000n
    )
    expect(derecho("madrid", cambio, { ...bi(3_000_001), ...edad(34) })).toBe(
      0n
    )
    expect(derecho("madrid", cambio, edad(35))).toBe(R)
    // Con 35 años y la renta familiar superada no hay derecho en ninguno de los dos años.
    expect(derecho("madrid", cambio, { ...bi(3_000_001), ...edad(35) })).toBe(
      0n
    )
    expect(derecho("madrid", cambio, edad(36))).toBe(0n)
    expect(
      derecho(
        "madrid",
        { codigo: "madrid_cambio_residencia_municipio_despoblacion" },
        edad(30)
      )
    ).toBe(R)

    const abonos = {
      codigo: "valenciana_abonos_culturales",
      baseCentimos: 20_000,
    }
    const v = "comunitat-valenciana"
    expect(derecho(v, abonos, bases(4_999_999))).toBe(3_465n)
    expect(derecho(v, abonos, bases(5_000_000))).toBe(0n)
    expect(derecho(v, { ...abonos, baseCentimos: 10_000 })).toBe(2_100n)

    const fertilidad = {
      codigo: "valenciana_tratamientos_fertilidad",
      baseCentimos: 5_000,
    }
    expect(derecho(v, fertilidad, edad(40))).toBe(10_000n)
    expect(derecho(v, { ...fertilidad, baseCentimos: 200_000 }, edad(45))).toBe(
      10_000n
    )
    expect(derecho(v, fertilidad, edad(39))).toBe(0n)
    expect(derecho(v, fertilidad, edad(46))).toBe(0n)
    expect(derecho(v, { ...fertilidad, baseCentimos: 0 }, edad(42))).toBe(0n)
    expect(derecho(v, fertilidad, { ...edad(42), ...bases(2_850_000) })).toBe(
      5_000n
    )
    expect(derecho(v, fertilidad, { ...edad(42), ...bases(3_000_001) })).toBe(
      0n
    )
  })

  it("porcentajes de la cuota íntegra autonómica", () => {
    const despoblamiento = {
      codigo: "cantabria_residencia_municipio_riesgo_despoblamiento",
    }
    expect(
      derecho("cantabria", despoblamiento, { ...edad(39), ...cuota(100_000) })
    ).toBe(20_000n)
    expect(
      derecho("cantabria", despoblamiento, { ...edad(39), ...cuota(300_000) })
    ).toBe(50_000n)
    // 20 % × 2.499,99 € = 499,998 €.
    expect(
      derecho("cantabria", despoblamiento, { ...edad(39), ...cuota(249_999) })
    ).toBe(50_000n)
    expect(
      derecho("cantabria", despoblamiento, { ...edad(40), ...cuota(100_000) })
    ).toBe(0n)
    expect(varias("cantabria", [despoblamiento])).toBe(P)

    const residencia = {
      codigo: "extremadura_residencia_municipios_menos_3000",
    }
    expect(
      derecho("extremadura", residencia, {
        ...bi(2_800_000),
        ...cuota(200_000),
      })
    ).toBe(30_000n)
    expect(
      derecho("extremadura", residencia, {
        ...bi(2_800_001),
        ...cuota(200_000),
      })
    ).toBe(0n)

    const traslado = { codigo: "extremadura_traslado_residencia_habitual" }
    expect(
      derecho("extremadura", traslado, { ...edad(35), ...cuota(200_000) })
    ).toBe(150_000n)
    expect(
      derecho("extremadura", traslado, { ...edad(36), ...cuota(200_000) })
    ).toBe(100_000n)
    // 50 % × 1.234,57 € = 617,285 €.
    expect(
      derecho("extremadura", traslado, { ...edad(36), ...cuota(123_457) })
    ).toBe(61_729n)
    expect(varias("extremadura", [traslado])).toBe(P)
  })
})

describe("fichas mixtas de 2025: otros conceptos por descendiente y repartos", () => {
  const edad = (edadContribuyente: number) => ({ edadContribuyente })
  const cuota = (centimos: number) => ({
    cuotaIntegraAutonomicaCentimos: centimos,
  })
  const cualificada = { colectivoCualificado: true }
  const numerosa = { categoriaFamiliaNumerosa: "general" as const }

  it("Andalucía gastos educativos: 15 % por descendiente hasta 150 €, con BI hasta 80.000 €", () => {
    const codigo = "andalucia_gastos_educativos"
    const uno = { codigo, personas: [{ gastoCentimos: 60_000 }] }
    expect(derecho("andalucia", uno, bi(8_000_000))).toBe(9_000n)
    expect(derecho("andalucia", uno, bi(8_000_001))).toBe(0n)
    expect(
      derecho("andalucia", {
        codigo,
        personas: [{ gastoCentimos: 60_000 }, { gastoCentimos: 200_000 }],
      })
    ).toBe(24_000n)
    expect(derecho("andalucia", { ...uno, titularesConDerecho: 2 })).toBe(P)
    // La norma no minora el gasto por ayudas.
    expect(
      derecho("andalucia", {
        codigo,
        personas: [{ gastoCentimos: 60_000, ayudasCentimos: 10_000 }],
      })
    ).toBe(P)
  })

  it("Aragón apoyo y autonomía: escala por BI, ayudas restadas después del límite y consorcio por mitades", () => {
    const apoyo = {
      codigo: "aragon_clases_apoyo_refuerzo",
      personas: [{ gastoCentimos: 160_000, ayudasCentimos: 2_000 }],
    }
    const escala: ReadonlyArray<readonly [number, bigint]> = [
      [650_000, 8_000n],
      [650_001, 6_000n],
      [1_000_000, 6_000n],
      [1_000_001, 3_000n],
      [1_250_000, 3_000n],
      [1_250_001, 0n],
    ]
    for (const [b, esperado] of escala) {
      expect(derecho("aragon", apoyo, bi(b))).toBe(esperado)
    }
    const conNumerosa = { ...apoyo, modalidad: numerosa }
    expect(derecho("aragon", conNumerosa, bi(3_000_000))).toBe(28_000n)
    expect(derecho("aragon", conNumerosa, bi(3_000_001))).toBe(0n)
    expect(
      derecho(
        "aragon",
        {
          codigo: "aragon_clases_apoyo_refuerzo",
          personas: [{ gastoCentimos: 40_000 }],
          titularesConDerecho: 2,
        },
        bi(1_250_000)
      )
    ).toBe(5_000n)

    const autonomia = "aragon_formacion_autonomia_menores_discapacidad"
    const menor = {
      edad: 17,
      discapacidad: discapacidad65,
      gastoCentimos: 160_000,
    }
    expect(
      derecho(
        "aragon",
        {
          codigo: autonomia,
          modalidad: numerosa,
          personas: [{ ...menor, ayudasCentimos: 4_000 }],
        },
        bi(3_000_000)
      )
    ).toBe(26_000n)
    expect(
      derecho(
        "aragon",
        {
          codigo: autonomia,
          modalidad: numerosa,
          personas: [menor],
          titularesConDerecho: 2,
        },
        bi(3_000_000)
      )
    ).toBe(20_000n)
    expect(
      derecho(
        "aragon",
        { codigo: autonomia, personas: [{ ...menor, edad: 18 }] },
        bi(600_000)
      )
    ).toBe(0n)
    expect(
      derecho(
        "aragon",
        {
          codigo: autonomia,
          personas: [{ ...menor, discapacidad: discapacidad33a64() }],
        },
        bi(600_000)
      )
    ).toBe(0n)
    expect(
      derecho(
        "aragon",
        { codigo: autonomia, personas: [{ ...menor, edad: 17.5 }] },
        bi(600_000)
      )
    ).toBe(P)
    expect(
      derecho(
        "aragon",
        { codigo: autonomia, personas: [{ gastoCentimos: 160_000 }] },
        bi(600_000)
      )
    ).toBe(P)
  })

  it("Asturias: gastos vitales por tramo de edad, libros por descendiente y abono de transporte", () => {
    const vitales = {
      codigo: "asturias_gastos_vitales_hasta_35",
      baseCentimos: 250_000,
    }
    expect(
      derecho("asturias", vitales, { ...bi(2_800_000), ...edad(25) })
    ).toBe(200_000n)
    expect(
      derecho("asturias", vitales, { ...bi(2_800_001), ...edad(25) })
    ).toBe(0n)
    expect(derecho("asturias", vitales, edad(30))).toBe(150_000n)
    expect(derecho("asturias", vitales, edad(35))).toBe(100_000n)
    expect(
      derecho("asturias", { ...vitales, baseCentimos: 50_000 }, edad(33))
    ).toBe(50_000n)
    for (const e of [26, 31, 36]) {
      expect(derecho("asturias", vitales, edad(e))).toBe(R)
      expect(
        derecho("asturias", vitales, { ...bi(2_800_001), ...edad(e) })
      ).toBe(0n)
    }
    expect(derecho("asturias", vitales, edad(37))).toBe(0n)

    const libros = {
      codigo: "asturias_libros_texto_material_escolar",
      personas: [{ gastoCentimos: 10_000, ayudasCentimos: 1_000 }],
    }
    const escala: ReadonlyArray<readonly [number, bigint]> = [
      [650_000, 4_000n],
      [650_001, 2_750n],
      [1_000_000, 2_750n],
      [1_000_001, 1_500n],
      [2_600_000, 1_500n],
      [2_600_001, 0n],
    ]
    for (const [b, esperado] of escala) {
      expect(derecho("asturias", libros, bi(b))).toBe(esperado)
    }
    expect(
      derecho(
        "asturias",
        { ...libros, modalidad: numerosa, titularesConDerecho: 2 },
        bi(2_000_000)
      )
    ).toBe(4_500n)
    expect(
      derecho("asturias", { ...libros, modalidad: numerosa }, bi(2_600_001))
    ).toBe(0n)
    // Dos titulares: cada uno toma la mitad del gasto con el límite entero (pág. 105).
    expect(
      derecho(
        "asturias",
        {
          codigo: libros.codigo,
          personas: [{ gastoCentimos: 20_000 }],
          titularesConDerecho: 2,
        },
        bi(600_000)
      )
    ).toBe(5_000n)

    const transporte = "asturias_transporte_publico_despoblamiento"
    expect(
      derecho(
        "asturias",
        {
          codigo: transporte,
          baseCentimos: 12_000,
          personas: [{ gastoCentimos: 400_000 }],
          titularesConDerecho: 2,
        },
        bi(3_500_000)
      )
    ).toBe(25_000n)
    expect(
      derecho(
        "asturias",
        { codigo: transporte, baseCentimos: 12_000 },
        bi(3_500_001)
      )
    ).toBe(0n)
    expect(
      derecho("asturias", {
        codigo: transporte,
        baseCentimos: 6_000,
        personas: [{ gastoCentimos: 50_000 }],
      })
    ).toBe(11_000n)
    expect(
      derecho("asturias", {
        codigo: transporte,
        personas: [{ gastoCentimos: 100_000 }],
      })
    ).toBe(10_000n)
    expect(derecho("asturias", { codigo: transporte })).toBe(P)
    expect(
      derecho("asturias", {
        codigo: transporte,
        personas: [null],
      } as unknown as SolicitudDeduccionAutonomica2025)
    ).toBe(P)
    expect(
      derecho("asturias", {
        codigo: transporte,
        baseCentimos: 5_000,
        personas: [],
      })
    ).toBe(5_000n)
    expect(derecho("asturias", { codigo: transporte, personas: [] })).toBe(P)
  })

  it("Balears: estudios fuera de la isla con tope en la cuota y plazas de difícil cobertura", () => {
    const estudios = {
      codigo: "balears_estudios_superiores_fuera_isla",
      titularesConDerecho: 2,
    }
    expect(
      derecho("illes-balears", estudios, {
        ...bi(3_300_000),
        ...cuota(400_000),
      })
    ).toBe(90_000n)
    expect(
      derecho("illes-balears", estudios, {
        ...bi(3_300_001),
        ...cuota(400_000),
      })
    ).toBe(0n)
    const solo = { codigo: "balears_estudios_superiores_fuera_isla" }
    expect(derecho("illes-balears", solo, cuota(200_000))).toBe(100_000n)
    expect(derecho("illes-balears", solo, cuota(400_000))).toBe(180_000n)
    // Dos titulares: 1.800 € / 2 frente al 50 % de la cuota propia.
    expect(derecho("illes-balears", estudios, cuota(200_000))).toBe(90_000n)

    const plazas = {
      codigo: "balears_plazas_dificil_cobertura",
      baseCentimos: 800_000,
    }
    const escala: ReadonlyArray<readonly [number, bigint]> = [
      [3_300_000, 200_000n],
      [3_300_001, 100_000n],
      [5_280_000, 100_000n],
      [5_280_001, 0n],
    ]
    for (const [b, esperado] of escala) {
      expect(derecho("illes-balears", plazas, bi(b))).toBe(esperado)
    }
    expect(
      derecho("illes-balears", { ...plazas, modalidad: cualificada })
    ).toBe(R)
  })

  it("Cantabria: desplazamiento de nuevos residentes y traslado por estudios", () => {
    const desplazamiento =
      "cantabria_desplazamiento_permanencia_nuevos_residentes"
    const casos: ReadonlyArray<readonly [number, boolean, bigint]> = [
      [400_000, false, 40_000n],
      [1_200_000, false, 100_000n],
      [400_000, true, 100_000n],
      [800_000, true, 150_000n],
    ]
    for (const [baseCentimos, laboral, esperado] of casos) {
      expect(
        derecho("cantabria", {
          codigo: desplazamiento,
          baseCentimos,
          ...(laboral ? { modalidad: cualificada } : {}),
        })
      ).toBe(esperado)
    }

    const estudios = "cantabria_traslado_estudios_despoblamiento"
    const conHijos = (...edades: ReadonlyArray<number>) => ({
      codigo: estudios,
      titularesConDerecho: 2,
      personas: edades.map((e) => ({ edad: e })),
    })
    expect(derecho("cantabria", conHijos(24))).toBe(10_000n)
    expect(derecho("cantabria", conHijos(24, 20))).toBe(20_000n)
    expect(derecho("cantabria", conHijos(25))).toBe(0n)
    expect(
      derecho("cantabria", { ...conHijos(24), titularesConDerecho: 1 })
    ).toBe(R)
    expect(
      derecho("cantabria", { ...conHijos(24), titularesConDerecho: 3 })
    ).toBe(P)
    expect(
      derecho("cantabria", {
        codigo: estudios,
        titularesConDerecho: 2,
        personas: [{}],
      })
    ).toBe(P)
    expect(derecho("cantabria", conHijos(Number.NaN))).toBe(P)
    expect(derecho("cantabria", conHijos(-1))).toBe(P)
  })

  it("Extremadura partos múltiples y Galicia centros históricos", () => {
    const partos = {
      codigo: "extremadura_partos_multiples",
      unidades: 2,
      titularesConDerecho: 2,
    }
    const rural = { municipioCualificado: true }
    expect(derecho("extremadura", partos, bi(1_900_000))).toBe(30_000n)
    expect(derecho("extremadura", partos, bi(1_900_001))).toBe(0n)
    expect(
      derecho("extremadura", { ...partos, modalidad: rural }, bi(2_800_000))
    ).toBe(30_000n)
    expect(
      derecho("extremadura", { ...partos, modalidad: rural }, bi(2_800_001))
    ).toBe(R)
    expect(
      derecho(
        "extremadura",
        { ...partos, modalidad: { ...rural, ...numerosa } },
        bi(4_000_000)
      )
    ).toBe(30_000n)
    expect(
      derecho(
        "extremadura",
        { codigo: "extremadura_partos_multiples", unidades: 3 },
        bi(1_500_000)
      )
    ).toBe(90_000n)
    expect(
      derecho(
        "extremadura",
        { codigo: "extremadura_partos_multiples" },
        bi(1_500_000)
      )
    ).toBe(P)

    const centros = "galicia_rehabilitacion_centros_historicos"
    expect(
      derecho("galicia", { codigo: centros, baseCentimos: 1_000_000 })
    ).toBe(150_000n)
    expect(
      derecho("galicia", { codigo: centros, baseCentimos: 8_000_000 })
    ).toBe(900_000n)
  })

  it("Murcia: idiomas con BI inferior a 25.000 € y material escolar menos ayudas", () => {
    const idiomas = {
      codigo: "murcia_ensenanza_idiomas",
      personas: [{ gastoCentimos: 100_000 }],
    }
    expect(derecho("murcia", idiomas, bi(2_499_999))).toBe(15_000n)
    expect(derecho("murcia", idiomas, bi(2_500_000))).toBe(0n)
    const comun = {
      codigo: "murcia_ensenanza_idiomas",
      personas: [{ gastoCentimos: 300_000 }],
    }
    expect(derecho("murcia", comun, bi(1_500_000))).toBe(30_000n)
    expect(
      derecho("murcia", { ...comun, titularesConDerecho: 2 }, bi(1_500_000))
    ).toBe(15_000n)
    // 15 % × 3,37 € = 0,5055 €, mitad arriba.
    expect(
      derecho(
        "murcia",
        {
          codigo: "murcia_ensenanza_idiomas",
          personas: [{ gastoCentimos: 337 }],
        },
        bi(1_500_000)
      )
    ).toBe(51n)
    // 15 % × 3,37 € / 2 = 0,25275 €: un solo redondeo.
    expect(
      derecho(
        "murcia",
        {
          codigo: "murcia_ensenanza_idiomas",
          personas: [{ gastoCentimos: 337 }],
          titularesConDerecho: 2,
        },
        bi(1_500_000)
      )
    ).toBe(25n)
    expect(
      derecho(
        "murcia",
        {
          codigo: "murcia_ensenanza_idiomas",
          personas: [{ gastoCentimos: 100_000, ayudasCentimos: 10_000 }],
        },
        bi(1_500_000)
      )
    ).toBe(P)

    const material = {
      codigo: "murcia_material_escolar_libros_texto",
      personas: [{ ayudasCentimos: 2_000 }],
    }
    expect(
      derecho("murcia", { ...material, titularesConDerecho: 2 }, bi(2_000_000))
    ).toBe(5_000n)
    expect(derecho("murcia", material, bi(2_000_001))).toBe(0n)
    expect(
      derecho("murcia", { ...material, modalidad: numerosa }, bi(3_300_000))
    ).toBe(10_000n)
    expect(
      derecho("murcia", { ...material, modalidad: numerosa }, bi(3_300_001))
    ).toBe(0n)
    expect(
      derecho(
        "murcia",
        {
          codigo: "murcia_material_escolar_libros_texto",
          personas: [{ ayudasCentimos: 13_000 }],
        },
        bi(1_500_000)
      )
    ).toBe(0n)
  })

  it("La Rioja: bicicletas, ejercicio físico y suministros de jóvenes emancipados", () => {
    const bici = "rioja_bicicletas_pedaleo_no_asistido"
    expect(derecho("la-rioja", { codigo: bici, baseCentimos: 20_000 })).toBe(
      3_000n
    )
    expect(derecho("la-rioja", { codigo: bici, baseCentimos: 40_000 })).toBe(
      5_000n
    )
    expect(
      derecho("la-rioja", {
        codigo: bici,
        baseCentimos: 40_000,
        titularesConDerecho: 2,
      })
    ).toBe(2_500n)
    expect(
      derecho("la-rioja", { codigo: bici, baseCentimos: 80_000, unidades: 2 })
    ).toBe(R)

    const deporte = {
      codigo: "rioja_ejercicio_fisico_deporte",
      baseCentimos: 50_000,
    }
    expect(derecho("la-rioja", deporte)).toBe(15_000n)
    expect(derecho("la-rioja", { ...deporte, modalidad: cualificada })).toBe(
      30_000n
    )
    expect(
      derecho("la-rioja", {
        ...deporte,
        modalidad: cualificada,
        titularesConDerecho: 2,
      })
    ).toBe(15_000n)
    expect(derecho("la-rioja", { ...deporte, baseCentimos: 150_000 })).toBe(
      30_000n
    )

    const joven = {
      ...edad(30),
      baseLiquidableGeneralYAhorroCentimos: 1_803_000,
      baseLiquidableAhorroCentimos: 0,
    }
    const internet = {
      codigo: "rioja_internet_jovenes_emancipados",
      baseCentimos: 100_000,
    }
    const rural = { municipioCualificado: true }
    expect(derecho("la-rioja", internet, joven)).toBe(30_000n)
    expect(derecho("la-rioja", { ...internet, modalidad: rural }, joven)).toBe(
      40_000n
    )
    expect(
      derecho(
        "la-rioja",
        { ...internet, modalidad: rural, titularesConDerecho: 2 },
        joven
      )
    ).toBe(20_000n)
    expect(
      derecho("la-rioja", internet, {
        ...joven,
        baseLiquidableGeneralYAhorroCentimos: 1_803_001,
      })
    ).toBe(0n)
    expect(
      derecho("la-rioja", internet, {
        ...joven,
        baseLiquidableGeneralYAhorroCentimos: 1_180_001,
        baseLiquidableAhorroCentimos: 180_001,
      })
    ).toBe(0n)
    expect(derecho("la-rioja", internet, { ...joven, ...edad(36) })).toBe(0n)
    expect(derecho("la-rioja", internet, { ...joven, ...edad(35) })).toBe(
      30_000n
    )
    expect(
      derecho("la-rioja", internet, {
        ...joven,
        baseLiquidableGeneralYAhorroCentimos: 1_983_000,
        baseLiquidableAhorroCentimos: 180_000,
      })
    ).toBe(30_000n)
    expect(
      derecho("la-rioja", { ...internet, modalidad: cualificada }, joven)
    ).toBe(40_000n)
    expect(derecho("la-rioja", internet, edad(30))).toBe(P)

    const luz = {
      codigo: "rioja_luz_gas_jovenes_emancipados",
      baseCentimos: 100_000,
    }
    expect(derecho("la-rioja", luz, joven)).toBe(15_000n)
    expect(derecho("la-rioja", { ...luz, modalidad: rural }, joven)).toBe(
      20_000n
    )
    expect(
      derecho(
        "la-rioja",
        { ...luz, modalidad: { ...rural, ...cualificada } },
        joven
      )
    ).toBe(25_000n)
    expect(
      derecho(
        "la-rioja",
        { ...luz, modalidad: cualificada, titularesConDerecho: 2 },
        joven
      )
    ).toBe(12_500n)
  })

  it("Valenciana formación musical: tope de 150 € con su propio coeficiente entre 54.000 y 60.000 €", () => {
    const v = "comunitat-valenciana"
    const musica = {
      codigo: "valenciana_fomento_formacion_musical",
      baseCentimos: 20_000,
    }
    const bases = (centimos: number) => ({
      baseLiquidableGeneralYAhorroCentimos: centimos,
    })
    expect(derecho(v, musica)).toBe(15_000n)
    expect(derecho(v, { ...musica, baseCentimos: 6_000 })).toBe(6_000n)
    expect(derecho(v, musica, bases(5_399_999))).toBe(15_000n)
    expect(derecho(v, musica, bases(5_700_000))).toBe(7_500n)
    expect(derecho(v, musica, bases(6_000_001))).toBe(0n)
    expect(derecho(v, { ...musica, titularesConDerecho: 2 })).toBe(10_000n)
    expect(
      derecho(v, { ...musica, baseCentimos: 40_000, titularesConDerecho: 2 })
    ).toBe(15_000n)
  })
})

describe("fichas mixtas de 2025: casos simples de otros conceptos y de vivienda", () => {
  const I = "IncompatibilidadMutua"
  const edad = (edadContribuyente: number) => ({ edadContribuyente })
  const cualificada = { colectivoCualificado: true }
  const rural = { municipioCualificado: true }
  const joven = {
    ...edad(30),
    baseLiquidableGeneralYAhorroCentimos: 1_803_000,
    baseLiquidableAhorroCentimos: 0,
  }

  it("Asturias traslado: 15 % hasta 1.000 €, o 2.000 € con trabajo cualificado", () => {
    const sol = {
      codigo: "asturias_traslado_domicilio_fiscal_motivos_laborales",
      baseCentimos: 800_000,
    }
    expect(derecho("asturias", sol)).toBe(100_000n)
    expect(derecho("asturias", { ...sol, baseCentimos: 500_000 })).toBe(75_000n)
    expect(derecho("asturias", { ...sol, modalidad: cualificada })).toBe(
      120_000n
    )
    expect(
      derecho("asturias", {
        ...sol,
        baseCentimos: 1_600_000,
        modalidad: cualificada,
      })
    ).toBe(200_000n)
  })

  it("Balears idiomas y ELA: límites por hijo y por afectado, y BI máxima", () => {
    const b = "illes-balears"
    const idiomas = {
      codigo: "balears_idiomas_extraescolares",
      baseCentimos: 100_000,
    }
    expect(derecho(b, idiomas, bi(3_300_000))).toBe(11_000n)
    expect(derecho(b, idiomas, bi(3_300_001))).toBe(0n)
    const dos = { ...idiomas, unidades: 2, baseCentimos: 110_000 }
    expect(derecho(b, dos)).toBe(16_500n)
    expect(derecho(b, { ...dos, titularesConDerecho: 2 })).toBe(8_250n)
    // Dos padres y el 15 % por encima del límite: el Manual se contradice (págs. 136-138).
    expect(derecho(b, { ...idiomas, titularesConDerecho: 2 })).toBe(R)
    // Con el 15 % igual al límite las dos lecturas coinciden: 330 € / 2.
    expect(
      derecho(b, {
        ...idiomas,
        unidades: 3,
        baseCentimos: 220_000,
        titularesConDerecho: 2,
      })
    ).toBe(16_500n)
    expect(
      derecho(b, { ...idiomas, titularesConDerecho: 2 }, bi(3_300_001))
    ).toBe(0n)

    const ela = { codigo: "balears_gastos_ela", baseCentimos: 400_000 }
    expect(derecho(b, ela, bi(5_280_000))).toBe(350_000n)
    expect(derecho(b, ela, bi(5_280_001))).toBe(0n)
    expect(derecho(b, { ...ela, baseCentimos: 90_000 })).toBe(90_000n)
    expect(derecho(b, { ...ela, titularesConDerecho: 2 })).toBe(R)
    expect(derecho(b, { ...ela, unidades: 2 })).toBe(R)
    expect(derecho(b, { ...ela, titularesConDerecho: 2 }, bi(5_280_001))).toBe(
      0n
    )
  })

  it("Canarias: bien de interés cultural con el 10 % de la cuota y estudios no superiores por descendiente", () => {
    const c = "canarias"
    const cuota = { cuotaIntegraAutonomicaCentimos: 200_000 }
    const bic = {
      codigo: "canarias_restauracion_bienes_interes_cultural",
      baseCentimos: 100_000,
    }
    expect(derecho(c, bic, cuota)).toBe(10_000n)
    expect(derecho(c, { ...bic, baseCentimos: 400_000 }, cuota)).toBe(20_000n)
    expect(
      varias(
        c,
        [
          bic,
          {
            codigo: "canarias_rehabilitacion_energetica_vivienda",
            importeAcreditadoCentimos: 10_000,
            requisitosAcreditados: true,
          },
        ],
        cuota
      )
    ).toBe(R)

    const estudios = {
      codigo: "canarias_estudios_no_superiores",
      baseCentimos: 30_000,
    }
    expect(derecho(c, estudios)).toBe(13_300n)
    expect(derecho(c, { ...estudios, unidades: 2 }, bi(4_645_500))).toBe(
      19_900n
    )
    expect(derecho(c, { ...estudios, unidades: 2 }, bi(4_645_501))).toBe(0n)
    expect(
      derecho(c, { ...estudios, unidades: 2, titularesConDerecho: 2 })
    ).toBe(9_950n)
    expect(
      derecho(c, {
        ...estudios,
        baseCentimos: 8_000,
        unidades: 2,
        titularesConDerecho: 2,
      })
    ).toBe(4_000n)
  })

  it("Cantabria y Castilla y León: cotizaciones de empleados de hogar", () => {
    const ayuda = { codigo: "cantabria_ayuda_domestica", baseCentimos: 100_000 }
    expect(derecho("cantabria", ayuda)).toBe(20_000n)
    expect(derecho("cantabria", { ...ayuda, baseCentimos: 200_000 })).toBe(
      30_000n
    )
    expect(derecho("cantabria", { ...ayuda, titularesConDerecho: 2 })).toBe(R)

    const cyl = "castilla-y-leon"
    const minimos = (autonomico: number, estatal: number, b: number) => ({
      minimoPersonalFamiliarAutonomicoCentimos: autonomico,
      minimoPersonalFamiliarEstatalCentimos: estatal,
      baseImponibleGeneralCentimos: b,
    })
    const hogar = {
      codigo: "cyl_cuotas_seguridad_social_empleados_hogar",
      baseCentimos: 120_000,
    }
    const dentro = minimos(555_000, 555_000, 2_445_000)
    expect(derecho(cyl, hogar, dentro)).toBe(18_000n)
    expect(derecho(cyl, hogar, minimos(555_000, 555_000, 2_445_001))).toBe(0n)
    expect(derecho(cyl, { ...hogar, baseCentimos: 300_000 }, dentro)).toBe(
      30_000n
    )
    // Dos con derecho: repartir cuotas o deducción solo se nota si llega a cambiar el céntimo.
    expect(
      derecho(
        cyl,
        { ...hogar, baseCentimos: 200_000, titularesConDerecho: 2 },
        dentro
      )
    ).toBe(15_000n)
    expect(
      derecho(
        cyl,
        { ...hogar, baseCentimos: 200_100, titularesConDerecho: 2 },
        dentro
      )
    ).toBe(R)
    // Con el mínimo autonómico cumple y con el estatal no.
    expect(derecho(cyl, hogar, minimos(600_000, 555_000, 2_480_000))).toBe(R)
  })

  it("La Rioja escuelas infantiles: menores de 3 años, 30 % del gasto neto hasta 600 € por menor", () => {
    const r = "la-rioja"
    const escuela = (personas: ReadonlyArray<PersonaSolicitud2025>) => ({
      codigo: "rioja_escuelas_infantiles_pequenos_municipios",
      personas,
    })
    const uno = escuela([{ edad: 1, gastoCentimos: 250_000 }])
    expect(derecho(r, uno, joven)).toBe(60_000n)
    expect(derecho(r, { ...uno, titularesConDerecho: 2 }, joven)).toBe(30_000n)
    expect(
      derecho(
        r,
        escuela([{ edad: 2, gastoCentimos: 120_000, ayudasCentimos: 20_000 }]),
        joven
      )
    ).toBe(30_000n)
    expect(
      derecho(r, uno, {
        ...joven,
        baseLiquidableGeneralYAhorroCentimos: 1_803_001,
      })
    ).toBe(0n)
    expect(
      derecho(r, escuela([{ edad: 3, gastoCentimos: 100_000 }]), joven)
    ).toBe(R)
    expect(
      derecho(r, escuela([{ edad: 4, gastoCentimos: 100_000 }]), joven)
    ).toBe(P)
  })

  it("La Rioja vehículos eléctricos: 15 % con precio hasta 50.000 €, 300 € o 225 € la bicicleta", () => {
    const r = "la-rioja"
    const coche = {
      codigo: "rioja_vehiculos_electricos_nuevos",
      baseCentimos: 200_000,
    }
    expect(derecho(r, coche)).toBe(30_000n)
    expect(derecho(r, { ...coche, baseCentimos: 180_000 })).toBe(27_000n)
    expect(derecho(r, { ...coche, modalidad: cualificada })).toBe(22_500n)
    expect(derecho(r, { ...coche, baseCentimos: 5_000_000 })).toBe(30_000n)
    expect(derecho(r, { ...coche, baseCentimos: 5_000_001 })).toBe(0n)
    expect(derecho(r, { ...coche, unidades: 2 })).toBe(R)
  })

  it("Aragón núcleos rurales: BI menos 5.550 € y la 0513 hasta 21.000 €, base máxima de 9.040 €", () => {
    const a = "aragon"
    const sol = {
      codigo: "aragon_vivienda_nucleos_rurales",
      baseCentimos: 1_000_000,
    }
    const con0513 = (centimos: number, b: number) => ({
      ...edad(30),
      minimoDescendientesEstatalCentimos: centimos,
      baseImponibleGeneralCentimos: b,
    })
    expect(derecho(a, sol, con0513(0, 2_000_000))).toBe(45_200n)
    expect(
      derecho(a, { ...sol, modalidad: rural }, con0513(0, 2_000_000))
    ).toBe(67_800n)
    expect(
      derecho(a, { ...sol, baseCentimos: 400_000 }, con0513(0, 2_000_000))
    ).toBe(20_000n)
    expect(derecho(a, sol, con0513(0, 2_655_000))).toBe(45_200n)
    expect(derecho(a, sol, con0513(0, 2_655_001))).toBe(0n)
    expect(derecho(a, sol, con0513(260_000, 2_915_000))).toBe(45_200n)
    expect(derecho(a, sol, con0513(260_000, 2_915_001))).toBe(0n)
    // Sin la 0513: por debajo de 26.550 € cumple; por encima decide el mínimo estatal total.
    expect(derecho(a, sol, { ...edad(30), ...bi(2_655_000) })).toBe(45_200n)
    expect(derecho(a, sol, { ...edad(30), ...bi(2_655_001) })).toBe(0n)
    expect(
      derecho(a, sol, {
        ...edad(30),
        ...bi(2_700_000),
        minimoPersonalFamiliarEstatalCentimos: 1_000_000,
      })
    ).toBe(R)
    expect(derecho(a, sol, { ...con0513(0, 2_000_000), ...edad(36) })).toBe(0n)
    expect(
      derecho(
        a,
        { ...sol, baseCentimos: 904_000 },
        { ...con0513(0, 2_000_000), ...edad(35) }
      )
    ).toBe(45_200n)
  })

  it("Cataluña víctimas de violencia machista: 20 % hasta 1.000 € o 25 % hasta 1.200 €, BI − 0520 hasta 30.000 €", () => {
    const ct = "catalunya"
    const sol = {
      codigo: "cataluna_alquiler_victimas_violencia_machista",
      baseCentimos: 400_000,
    }
    expect(derecho(ct, sol)).toBe(80_000n)
    expect(derecho(ct, { ...sol, baseCentimos: 600_000 })).toBe(100_000n)
    expect(
      derecho(ct, {
        ...sol,
        baseCentimos: 600_000,
        modalidad: { conDescendientes: true },
      })
    ).toBe(120_000n)
    expect(
      derecho(ct, sol, { discapacidadContribuyente: discapacidad65 })
    ).toBe(100_000n)
    expect(
      derecho(ct, sol, {
        ...bi(3_555_000),
        minimoPersonalFamiliarAutonomicoCentimos: 555_000,
      })
    ).toBe(80_000n)
    expect(
      derecho(ct, sol, {
        ...bi(3_555_001),
        minimoPersonalFamiliarAutonomicoCentimos: 555_000,
      })
    ).toBe(0n)
    expect(derecho(ct, { ...sol, titularesConDerecho: 2 })).toBe(R)
    // La discapacidad del 33 al 64 % no eleva el porcentaje.
    expect(
      derecho(ct, sol, { discapacidadContribuyente: discapacidad33a64() })
    ).toBe(80_000n)
  })

  it("Galicia alquiler: 10 % hasta 300 €, 20 % hasta 600 € con dos hijos menores, doble con discapacidad", () => {
    const g = "galicia"
    const sol = {
      codigo: "galicia_alquiler_vivienda_habitual",
      baseCentimos: 200_000,
    }
    const dosHijos = { numeroHijos: 2 }
    expect(derecho(g, sol, edad(35))).toBe(20_000n)
    expect(derecho(g, { ...sol, baseCentimos: 400_000 }, edad(35))).toBe(
      30_000n
    )
    expect(
      derecho(
        g,
        { ...sol, baseCentimos: 400_000, modalidad: dosHijos },
        edad(35)
      )
    ).toBe(60_000n)
    const conDiscapacidad = {
      ...edad(35),
      discapacidadContribuyente: discapacidad33a64(),
    }
    expect(derecho(g, sol, conDiscapacidad)).toBe(40_000n)
    expect(
      derecho(
        g,
        { ...sol, baseCentimos: 400_000, modalidad: dosHijos },
        conDiscapacidad
      )
    ).toBe(120_000n)
    expect(derecho(g, sol, edad(36))).toBe(0n)
    expect(derecho(g, sol, { ...edad(35), ...bi(2_200_000) })).toBe(20_000n)
    expect(derecho(g, sol, { ...edad(35), ...bi(2_200_001) })).toBe(0n)
    expect(derecho(g, { ...sol, titularesConDerecho: 2 }, edad(35))).toBe(R)
    expect(derecho(g, { ...sol, unidades: 2 }, edad(35))).toBe(R)
    expect(derecho(g, { ...sol, modalidad: dosHijos }, edad(35))).toBe(40_000n)
    expect(
      derecho(g, { ...sol, modalidad: { numeroHijos: 1 } }, edad(35))
    ).toBe(20_000n)
  })

  it("La Rioja alquiler de menores de 36: 10 % hasta 300 € o 20 % hasta 400 € en pequeño municipio, por contrato", () => {
    const r = "la-rioja"
    const sol = {
      codigo: "rioja_arrendamiento_menores_36",
      baseCentimos: 200_000,
    }
    expect(derecho(r, sol, joven)).toBe(20_000n)
    expect(derecho(r, { ...sol, baseCentimos: 400_000 }, joven)).toBe(30_000n)
    const pequeno = { ...sol, baseCentimos: 400_000, modalidad: rural }
    expect(derecho(r, pequeno, joven)).toBe(40_000n)
    expect(derecho(r, { ...pequeno, titularesConDerecho: 2 }, joven)).toBe(
      20_000n
    )
    expect(derecho(r, { ...sol, unidades: 2 }, joven)).toBe(R)
    expect(derecho(r, sol, { ...joven, ...edad(36) })).toBe(0n)
    expect(
      derecho(r, { ...sol, baseCentimos: 150_000, modalidad: rural }, joven)
    ).toBe(30_000n)
    expect(derecho(r, { ...sol, titularesConDerecho: 2 }, joven)).toBe(10_000n)
    // Sin derecho a deducción alguna por inversión en vivienda habitual (pág. 502).
    for (const inversion of [
      "rioja_vivienda_habitual_pequenos_municipios",
      "rioja_inversion_vivienda_jovenes_menores_36",
      "rioja_adquisicion_construccion_vivienda_jovenes",
      "rioja_obras_rehabilitacion_vivienda_habitual",
      "rioja_adecuacion_vivienda_discapacidad",
    ]) {
      expect(
        varias(
          r,
          [
            sol,
            {
              codigo: inversion,
              importeAcreditadoCentimos: 10_000,
              requisitosAcreditados: true,
            },
          ],
          joven
        )
      ).toBe(I)
    }
  })
})

describe("fichas mixtas de 2025 dentro de la liquidación", () => {
  it.effect(
    "Galicia nacimiento resta el mínimo autonómico de la propia liquidación",
    () =>
      Effect.gen(function* () {
        // BI de 25.000 €: por sí sola pasa de 22.000 €, pero menos el mínimo (contribuyente e hijo) no.
        const liq = yield* liquidar(
          conRenta("galicia", 2_500_000, {
            descendientes: [nacido2025],
            deduccionesAutonomicas2025: [
              {
                codigo: "galicia_nacimiento_adopcion_hijos",
                titularesConDerecho: 2,
                personas: hijos(1),
              },
            ],
          })
        )
        expect(liq.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(18_000n)
        expect(liq.deduccionesAutonomicas2025[0]!.paginasManual).toEqual([
          364, 365, 366,
        ])
      })
  )

  it.effect(
    "Valenciana familia numerosa usa las bases liquidables de la liquidación",
    () =>
      Effect.gen(function* () {
        const liq = yield* liquidar(
          conRenta("comunitat-valenciana", 2_850_000, {
            deduccionesAutonomicas2025: [
              {
                codigo: "valenciana_familia_numerosa_monoparental",
                modalidad: { categoriaFamiliaNumerosa: "general" },
              },
            ],
          })
        )
        expect(liq.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(16_500n)
      })
  )

  it.effect(
    "Madrid familia numerosa especial absorbe la cuota íntegra autonómica y la cuota líquida queda en cero",
    () =>
      Effect.gen(function* () {
        const liq = yield* liquidar(
          conRenta("madrid", 3_000_000, {
            deduccionesAutonomicas2025: [
              {
                codigo: "madrid_condicion_familia_numerosa",
                modalidad: {
                  categoriaFamiliaNumerosa: "especial",
                  unidadFamiliar: {
                    miembros: 5,
                    basesImponiblesRestoCentimos: 0,
                  },
                },
              },
            ],
          })
        )
        const integra = liq.cuotaIntegra.autonomico.centimos
        expect(integra).toBeGreaterThan(0)
        expect(liq.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(
          BigInt(integra)
        )
        expect(liq.cuotaLiquida.autonomico.centimos).toBe(0)
      })
  )

  it.effect(
    "un hecho que falta deja la regla pendiente y un dato inválido es contradictorio",
    () =>
      Effect.gen(function* () {
        const pendiente = yield* Effect.flip(
          liquidar(
            conRenta("catalunya", 2_000_000, {
              deduccionesAutonomicas2025: [
                { codigo: "cataluna_donativos_idi", baseCentimos: 20_000 },
              ],
            })
          )
        )
        expect(pendiente._tag).toBe("ReglaPendienteCorte1")
        const invalida = yield* Effect.flip(
          liquidar(
            conRenta("canarias", 2_000_000, {
              deduccionesAutonomicas2025: [
                { codigo: "canarias_nacimiento_adopcion_hijos" },
              ],
            })
          )
        )
        expect(
          invalida._tag === "LiquidacionCorte1NoDeterminada" && invalida.motivo
        ).toBe("HechosContradictorios")
      })
  )
})

const conAhorro = (rendimientoIntegroCentimos: number) => ({
  capitalMobiliario: [
    {
      rendimientoIntegroCentimos,
      gastosDeduciblesCentimos: 0,
      origen: { _tag: "CesionCapitales" as const, entidadVinculada: false },
      obtenidoEnCeutaMelilla: false,
    },
  ],
})

describe("fichas de circunstancias familiares de 2025 dentro de la liquidación", () => {
  it.effect(
    "La Rioja escolarización de 0 a 3 lee las bases liquidables general y del ahorro de la liquidación",
    () =>
      Effect.gen(function* () {
        const solicitud = {
          codigo: "rioja_hijo_0_3_escolarizado",
          personas: [{ gastoCentimos: 400_000 }],
        }
        const dentro = yield* liquidar(
          conRenta("la-rioja", 1_500_000, {
            ...conAhorro(180_000),
            deduccionesAutonomicas2025: [solicitud],
          })
        )
        expect(dentro.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(
          60_000n
        )
        const fuera = yield* liquidar(
          conRenta("la-rioja", 1_500_000, {
            ...conAhorro(180_001),
            deduccionesAutonomicas2025: [solicitud],
          })
        )
        expect(fuera.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(0n)
      })
  )

  it.effect("Aragón guardería lee la BI del ahorro de la liquidación", () =>
    Effect.gen(function* () {
      const solicitud = {
        codigo: "aragon_guarderia_menores_3",
        personas: [{ edad: 1, gastoCentimos: 300_000 }],
      }
      const dentro = yield* liquidar(
        conRenta("aragon", 2_000_000, {
          ...conAhorro(400_000),
          deduccionesAutonomicas2025: [solicitud],
        })
      )
      expect(dentro.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(
        25_000n
      )
      const fuera = yield* liquidar(
        conRenta("aragon", 2_000_000, {
          ...conAhorro(400_001),
          deduccionesAutonomicas2025: [solicitud],
        })
      )
      expect(fuera.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(0n)
    })
  )

  it.effect(
    "el tramo catalán de vivienda no se suma al que ya sale de la vivienda habitual",
    () =>
      Effect.gen(function* () {
        const vivienda: Partial<HechosCorte1> = {
          deduccionesEstatales: {
            viviendaHabitual: {
              inversiones: [
                {
                  _tag: "AdquisicionOConstruccion",
                  cantidadesCentimos: 904_000,
                  anteriorA2013: true,
                },
              ],
              deduccionPreviaA2013: { _tag: "Practicada" },
              tramoAutonomico: { _tag: "Supletorio" },
            },
          },
        }
        const declarada: Partial<HechosCorte1> = {
          deduccionesAutonomicas2025: [
            {
              codigo: "cataluna_tramo_autonomico_inversion_vivienda_habitual",
              importeAcreditadoCentimos: 67_800,
              requisitosAcreditados: true,
            },
          ],
        }
        const error = yield* Effect.flip(
          liquidar(
            conRenta("catalunya", 3_000_000, { ...vivienda, ...declarada })
          )
        )
        expect(error).toMatchObject({
          _tag: "LiquidacionCorte1NoDeterminada",
          motivo: "HechosContradictorios",
        })
        const sola = yield* liquidar(
          conRenta("catalunya", 3_000_000, declarada)
        )
        expect(sola.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(
          67_800n
        )
      })
  )

  it.effect(
    "Valenciana guardería aplica el coeficiente con las bases liquidables de la liquidación",
    () =>
      Effect.gen(function* () {
        const liq = yield* liquidar(
          conRenta("comunitat-valenciana", 2_850_000, {
            deduccionesAutonomicas2025: [
              {
                codigo: "valenciana_custodia_guarderias_menores_3",
                personas: [{ dias: 365, gastoCentimos: 300_000 }],
              },
            ],
          })
        )
        expect(liq.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(14_850n)
      })
  )
})

describe("donativos de 2025 dentro de la liquidación", () => {
  it.effect(
    "Madrid limita la base al 10 % de las bases liquidables de la liquidación",
    () =>
      Effect.gen(function* () {
        const liq = yield* liquidar(
          conRenta("madrid", 2_000_000, {
            deduccionesAutonomicas2025: [
              {
                codigo: "madrid_donativos_fundaciones_clubes_deportivos",
                baseCentimos: 300_000,
              },
            ],
          })
        )
        expect(liq.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(30_000n)
        expect(liq.deduccionesAutonomicas2025[0]!.paginasManual).toEqual([413])
      })
  )

  it.effect(
    "dos donativos valencianos que juntos pasan del 30 % de las bases dejan la regla pendiente",
    () =>
      Effect.gen(function* () {
        const pendiente = yield* Effect.flip(
          liquidar(
            conRenta("comunitat-valenciana", 2_000_000, {
              deduccionesAutonomicas2025: [
                {
                  codigo: "valenciana_donaciones_lengua_valenciana",
                  baseCentimos: 400_000,
                },
                {
                  codigo:
                    "valenciana_donativos_conservacion_patrimonio_cultural",
                  baseCentimos: 400_000,
                },
              ],
            })
          )
        )
        expect(pendiente._tag).toBe("ReglaPendienteCorte1")
      })
  )
})

describe("vivienda de 2025 dentro de la liquidación", () => {
  it.effect(
    "el alquiler no se suma a la deducción estatal por inversión en vivienda habitual",
    () =>
      Effect.gen(function* () {
        const con = (
          residencia: "murcia" | "comunitat-valenciana",
          solicitud: SolicitudDeduccionAutonomica2025,
          anteriorA2013: boolean
        ) =>
          liquidar(
            conRenta(residencia, 2_400_000, {
              deduccionesEstatales: {
                viviendaHabitual: {
                  inversiones: [
                    {
                      _tag: "AdquisicionOConstruccion",
                      cantidadesCentimos: 400_000,
                      anteriorA2013,
                    },
                  ],
                  deduccionPreviaA2013: { _tag: "Practicada" },
                  tramoAutonomico: { _tag: "Supletorio" },
                },
              },
              deduccionesAutonomicas2025: [solicitud],
            })
          )
        const casos = [
          [
            "murcia",
            {
              codigo: "murcia_arrendamiento_vivienda_habitual",
              baseCentimos: 300_000,
            },
          ],
          [
            "comunitat-valenciana",
            {
              codigo: "valenciana_arrendamiento_cesion_uso_vivienda",
              baseCentimos: 300_000,
              diasContrato: 181,
            },
          ],
        ] as const
        for (const [residencia, solicitud] of casos) {
          const conDerecho = yield* Effect.flip(
            con(residencia, solicitud, true)
          )
          expect(conDerecho).toMatchObject({ motivo: "HechosContradictorios" })
          // La compra posterior a 2012 no da derecho a la estatal.
          const sinDerecho = yield* con(residencia, solicitud, false)
          expect(
            sinDerecho.deduccionesAutonomicas2025[0]!.derechoCentimos
          ).toBeGreaterThan(0n)
        }
      })
  )

  it.effect("una lista de deducciones que no es una lista se rechaza", () =>
    Effect.gen(function* () {
      for (const lista of [null, "", { length: 0 }]) {
        const error = yield* Effect.flip(
          liquidar(
            conRenta("madrid", 2_400_000, {
              deduccionesAutonomicas2025:
                lista as unknown as ReadonlyArray<never>,
            })
          )
        )
        expect(error).toMatchObject({ motivo: "HechosContradictorios" })
      }
    })
  )

  const alquiler = {
    codigo: "clm_arrendamiento_dacion_pago",
    baseCentimos: 400_000,
    diasContrato: 365,
  }

  it.effect(
    "Castilla-La Mancha resta a la BI el mínimo autonómico por descendientes de la liquidación",
    () =>
      Effect.gen(function* () {
        // Sin descendientes la 0514 es 0: BI > 12.500 € sin derecho.
        const sinDerecho = yield* liquidar(
          conRenta("castilla-la-mancha", 1_900_000, {
            deduccionesAutonomicas2025: [alquiler],
          })
        )
        expect(sinDerecho.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(
          0n
        )
        expect(sinDerecho.deduccionesAutonomicas2025[0]!.paginasManual).toEqual(
          [254, 255]
        )
        const conDerecho = yield* liquidar(
          conRenta("castilla-la-mancha", 1_200_000, {
            deduccionesAutonomicas2025: [alquiler],
          })
        )
        expect(conDerecho.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(
          50_000n
        )
        const sinHijos = yield* liquidar(
          conRenta("castilla-la-mancha", 1_500_000, {
            deduccionesAutonomicas2025: [alquiler],
          })
        )
        expect(sinHijos.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(0n)
        // Un hijo nacido en 2025 con dos progenitores: (2.400 + 2.800) / 2 = 2.600 € en la 0514;
        // su discapacidad va al art. 60 y no entra.
        const conHijo = (
          centimos: number,
          hijo: HechosCorte1["descendientes"][number]
        ) =>
          liquidar(
            conRenta("castilla-la-mancha", centimos, {
              descendientes: [hijo],
              deduccionesAutonomicas2025: [alquiler],
            })
          )
        const dentro = yield* conHijo(1_510_000, nacido2025)
        expect(dentro.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(
          50_000n
        )
        const fuera = yield* conHijo(1_510_001, {
          ...nacido2025,
          discapacidad: discapacidad33a64(),
        })
        expect(fuera.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(0n)
      })
  )

  it.effect(
    "Valenciana reduce el límite del alquiler por trabajo con las bases liquidables de la liquidación",
    () =>
      Effect.gen(function* () {
        const liq = yield* liquidar(
          conRenta("comunitat-valenciana", 2_850_000, {
            deduccionesAutonomicas2025: [
              {
                codigo: "valenciana_arrendamiento_actividad_distinto_municipio",
                baseCentimos: 300_000,
                diasContrato: 365,
              },
            ],
          })
        )
        expect(liq.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(11_200n)
      })
  )

  it.effect(
    "Castilla-La Mancha joven toma la edad del contribuyente de la liquidación",
    () =>
      Effect.gen(function* () {
        const solicitud = {
          codigo: "clm_arrendamiento_menores_36",
          baseCentimos: 400_000,
        }
        const joven = yield* liquidar(
          conRenta("castilla-la-mancha", 1_200_000, {
            contribuyente: { edad: 35, discapacidad: sinDiscapacidad },
            deduccionesAutonomicas2025: [solicitud],
          })
        )
        expect(joven.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(
          50_000n
        )
        const mayor = yield* liquidar(
          conRenta("castilla-la-mancha", 1_200_000, {
            deduccionesAutonomicas2025: [solicitud],
          })
        )
        expect(mayor.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(0n)
      })
  )
})

describe("otros conceptos de 2025 dentro de la liquidación", () => {
  it.effect(
    "Extremadura aplica el 15 % a la cuota íntegra autonómica de la liquidación",
    () =>
      Effect.gen(function* () {
        const solicitud = {
          codigo: "extremadura_residencia_municipios_menos_3000",
        }
        const liq = yield* liquidar(
          conRenta("extremadura", 1_500_000, {
            deduccionesAutonomicas2025: [solicitud],
          })
        )
        const integra = BigInt(liq.cuotaIntegra.autonomico.centimos)
        expect(integra).toBeGreaterThan(0n)
        expect(liq.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(
          (integra * 15n + 50n) / 100n
        )
        const fuera = yield* liquidar(
          conRenta("extremadura", 2_800_001, {
            deduccionesAutonomicas2025: [solicitud],
          })
        )
        expect(fuera.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(0n)
      })
  )

  it.effect(
    "Valenciana mira las bases liquidables y Murcia la edad del contribuyente de la liquidación",
    () =>
      Effect.gen(function* () {
        const abonos = {
          codigo: "valenciana_abonos_culturales",
          baseCentimos: 20_000,
        }
        const dentro = yield* liquidar(
          conRenta("comunitat-valenciana", 4_000_000, {
            deduccionesAutonomicas2025: [abonos],
          })
        )
        expect(dentro.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(
          3_465n
        )
        const fuera = yield* liquidar(
          conRenta("comunitat-valenciana", 5_000_000, {
            deduccionesAutonomicas2025: [abonos],
          })
        )
        expect(fuera.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(0n)

        const deporte = {
          codigo: "murcia_deporte_actividades_saludables",
          baseCentimos: 20_000,
        }
        const mayor = yield* liquidar(
          conRenta("murcia", 1_500_000, {
            contribuyente: { edad: 65, discapacidad: sinDiscapacidad },
            deduccionesAutonomicas2025: [deporte],
          })
        )
        expect(mayor.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(
          15_000n
        )
        const general = yield* liquidar(
          conRenta("murcia", 1_500_000, {
            deduccionesAutonomicas2025: [deporte],
          })
        )
        expect(general.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(
          6_000n
        )
      })
  )
})

describe("otros conceptos de 2025 por descendiente dentro de la liquidación", () => {
  it.effect(
    "La Rioja lee la edad y las bases liquidables general y del ahorro de la liquidación",
    () =>
      Effect.gen(function* () {
        const internet = {
          codigo: "rioja_internet_jovenes_emancipados",
          baseCentimos: 100_000,
        }
        const joven = { edad: 30, discapacidad: sinDiscapacidad }
        const dentro = yield* liquidar(
          conRenta("la-rioja", 1_500_000, {
            contribuyente: joven,
            deduccionesAutonomicas2025: [internet],
          })
        )
        expect(dentro.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(
          30_000n
        )
        const fuera = yield* liquidar(
          conRenta("la-rioja", 1_900_000, {
            contribuyente: joven,
            deduccionesAutonomicas2025: [internet],
          })
        )
        expect(fuera.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(0n)
        const mayor = yield* liquidar(
          conRenta("la-rioja", 1_500_000, {
            deduccionesAutonomicas2025: [internet],
          })
        )
        expect(mayor.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(0n)
      })
  )
})

describe("casos simples de vivienda de 2025 dentro de la liquidación", () => {
  it.effect(
    "Aragón resta a la BI el mínimo estatal por descendientes (0513) de la liquidación",
    () =>
      Effect.gen(function* () {
        const sol = {
          codigo: "aragon_vivienda_nucleos_rurales",
          baseCentimos: 1_000_000,
        }
        // Un hijo nacido en 2025 con dos progenitores: (2.400 + 2.800) / 2 = 2.600 € en la
        // 0513; con 5.550 € del contribuyente, BI hasta 29.150 €.
        const conHijo = (centimos: number) =>
          liquidar(
            conRenta("aragon", centimos, {
              contribuyente: { edad: 30, discapacidad: sinDiscapacidad },
              descendientes: [nacido2025],
              deduccionesAutonomicas2025: [sol],
            })
          )
        const dentro = yield* conHijo(2_915_000)
        expect(dentro.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(
          45_200n
        )
        const fuera = yield* conHijo(2_915_001)
        expect(fuera.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(0n)
      })
  )
})

describe("deducciones de 2025 que leen otras partes de la liquidación", () => {
  const DONATIVO = {
    donativos: {
      ley49: [
        {
          entidad: "Fundación de prueba",
          importeCentimos: 100_000,
          plurianual: false,
          actividadPrioritaria: false,
        },
      ],
      fundacionesNoLey49Centimos: 0,
      partidosPoliticosCentimos: 0,
    },
  } as const

  it.effect(
    "Asturias, ayudas ELA: la ayuda por los dos tipos medios truncados a dos decimales",
    () =>
      Effect.gen(function* () {
        const r = yield* liquidar(
          conRenta("asturias", 2_000_000, {
            deduccionesAutonomicas2025: [
              { codigo: "asturias_ayudas_ela", baseCentimos: 100_000 },
            ],
          })
        )
        // 1.561,50 € y 1.522,90 € sobre 20.000 €: 7,80 % y 7,61 %.
        expect(r.cuotaIntegra.estatal.centimos).toBe(156_150)
        expect(r.cuotaIntegra.autonomico.centimos).toBe(152_290)
        expect(r.deduccionesAutonomicas2025[0]?.derechoCentimos).toBe(15_410n)
      })
  )

  it.effect(
    "Valenciana, dos o más descendientes: 10 % de la cuota tras la mitad autonómica de los donativos",
    () =>
      Effect.gen(function* () {
        const hechos = {
          descendientes: [nacido2025, nacido2025],
          deduccionesAutonomicas2025: [
            {
              codigo: "valenciana_dos_o_mas_descendientes",
              modalidad: {
                unidadFamiliar: {
                  miembros: 4,
                  basesImponiblesRestoCentimos: 0,
                },
              },
            },
          ],
        }
        const sin = yield* liquidar(
          conRenta("comunitat-valenciana", 2_000_000, hechos)
        )
        const con = yield* liquidar(
          conRenta("comunitat-valenciana", 2_000_000, {
            ...hechos,
            deduccionesEstatales: DONATIVO,
          })
        )
        expect(sin.cuotaIntegra.autonomico.centimos).toBe(96_090)
        expect(sin.deduccionesAutonomicas2025[0]?.derechoCentimos).toBe(9_609n)
        // 80 % de 250 € y 40 % de 750 € son 500 €: 250 € minoran la cuota autonómica.
        expect(con.deduccionesAutonomicas2025[0]?.derechoCentimos).toBe(7_109n)
        expect(
          con.deduccionesEstatales.autonomica.tramos[0].deducibleCentimos
        ).toBe(25_000 + 7_109)
      })
  )
})
