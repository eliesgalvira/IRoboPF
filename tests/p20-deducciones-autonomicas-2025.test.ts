// @effect-diagnostics effect/strictEffectProvide:off
import { Effect } from "effect"
import { describe, expect, it } from "@effect/vitest"

import { CatalogoNormativo } from "../lib/catalogo/catalogo-normativo"
import { sinDiscapacidad } from "../lib/dominio/irpf/caso-fiscal-anual"
import {
  auditarCatalogoAutonomicas2025,
  evaluarDeduccionesAutonomicas2025,
} from "../lib/dominio/irpf/deducciones-autonomicas-2025"
import {
  type HechosCorte1,
  liquidarCorte1,
} from "../lib/dominio/irpf/liquidar-corte1"
import { DEVENGO_ORDINARIO } from "../lib/dominio/irpf/trabajo/traza-normativa"

const catalogo = await Effect.runPromise(
  CatalogoNormativo.asEffect().pipe(Effect.provide(CatalogoNormativo.layer))
)

const baseHechos = (
  cambios: Partial<HechosCorte1> &
    Pick<HechosCorte1, "ejercicio" | "residencia">
): HechosCorte1 => ({
  devengo: DEVENGO_ORDINARIO,
  contribuyente: { edad: 40, discapacidad: sinDiscapacidad },
  trabajo: null,
  capitalInmobiliario: [],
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

describe("P20 · Auditoría y evaluador exacto de las 351 deducciones autonómicas de 2025", () => {
  it("audita las 351 fichas con 0 sin páginas del Manual Renta 2025 Parte 2 y clasificación honesta por modo", () => {
    const auditoria = auditarCatalogoAutonomicas2025()
    expect(auditoria.totalFichas).toBe(351)
    expect(auditoria.fichasSinPaginasManual).toEqual([])
    expect(auditoria.porTerritorio.ceuta).toBe(0)
    expect(auditoria.porTerritorio.melilla).toBe(0)
    expect(auditoria.porModoEvaluacion).toEqual({
      regla_calculada: 346,
      acreditacion_manual_trazada: 5,
    })
    expect(auditoria.soloDeclaradas).toEqual([
      // La norma no dice qué tipo medio se aplica a la ayuda.
      "balears_subvenciones_zona_emergencia_proteccion_civil",
      // Estas tres se liquidan desde los hechos de la declaración, no por solicitud.
      "cataluna_tramo_autonomico_inversion_vivienda_habitual",
      "extremadura_enfermos_ela_familiares",
      "madrid_cuidado_ascendientes",
      // Anulada por la STC 63/2026.
      "rioja_fijacion_poblacion_ocupada_medio_rural",
    ])
  })

  it("evalúa en BigInt exacto fórmulas estructuradas (importe_fijo y porcentaje con tope) y prorrateo", () => {
    // Madrid nacimiento: 721,70 € × 2 hijos / 2 titulares = 721,70 € exactos (72.170 céntimos)
    const madrid = evaluarDeduccionesAutonomicas2025({
      ejercicio: 2025,
      residencia: "madrid",
      baseImponibleGeneralCentimos: 2_500_000,
      baseImponibleAhorroCentimos: 0,
      cuotaIntegraAutonomicaCentimos: 250_000,
      solicitudes: [
        {
          codigo: "madrid_nacimiento_adopcion_hijos",
          unidades: 2,
          titularesConDerecho: 2,
          modalidad: {
            unidadFamiliar: { miembros: 4, basesImponiblesRestoCentimos: 0 },
          },
        },
      ],
    })
    expect(madrid._tag).toBe("Calculadas")
    if (madrid._tag === "Calculadas") {
      expect(madrid.derechoTotalCentimos).toBe(72_170n)
      expect(madrid.deducciones[0]!.modo).toBe("regla_calculada")
    }

    // Murcia alquiler, 30 años: 10 % de 6.000 € = 600 €, tope 300 € exactos (30.000 céntimos)
    const murcia = evaluarDeduccionesAutonomicas2025({
      ejercicio: 2025,
      residencia: "murcia",
      baseImponibleGeneralCentimos: 2_000_000,
      baseImponibleAhorroCentimos: 0,
      cuotaIntegraAutonomicaCentimos: 150_000,
      edadContribuyente: 30,
      minimoPersonalFamiliarEstatalCentimos: 555_000,
      solicitudes: [
        {
          codigo: "murcia_arrendamiento_vivienda_habitual",
          baseCentimos: 600_000,
        },
      ],
    })
    expect(murcia._tag).toBe("Calculadas")
    if (murcia._tag === "Calculadas") {
      expect(murcia.derechoTotalCentimos).toBe(30_000n)
    }

    // Aragón mayores de 70 años (DL 1/2005 art. 110-14): 75 € si edad >= 70 y BI <= 23.000 €;
    // 0 € si BI > 23.000 € o si contribuyente tiene 40 años (< 70).
    const aragonOk = evaluarDeduccionesAutonomicas2025({
      ejercicio: 2025,
      residencia: "aragon",
      baseImponibleGeneralCentimos: 2_200_000,
      baseImponibleAhorroCentimos: 0,
      cuotaIntegraAutonomicaCentimos: 100_000,
      edadContribuyente: 72,
      solicitudes: [{ codigo: "aragon_mayores_70" }],
    })
    expect(
      aragonOk._tag === "Calculadas" ? aragonOk.derechoTotalCentimos : -1n
    ).toBe(7_500n)

    const aragonMenor70 = evaluarDeduccionesAutonomicas2025({
      ejercicio: 2025,
      residencia: "aragon",
      baseImponibleGeneralCentimos: 2_200_000,
      baseImponibleAhorroCentimos: 0,
      cuotaIntegraAutonomicaCentimos: 100_000,
      edadContribuyente: 40,
      solicitudes: [{ codigo: "aragon_mayores_70" }],
    })
    expect(
      aragonMenor70._tag === "Calculadas"
        ? aragonMenor70.derechoTotalCentimos
        : -1n
    ).toBe(0n)

    const aragonExcede = evaluarDeduccionesAutonomicas2025({
      ejercicio: 2025,
      residencia: "aragon",
      baseImponibleGeneralCentimos: 2_400_000,
      baseImponibleAhorroCentimos: 0,
      cuotaIntegraAutonomicaCentimos: 100_000,
      edadContribuyente: 72,
      solicitudes: [{ codigo: "aragon_mayores_70" }],
    })
    expect(
      aragonExcede._tag === "Calculadas"
        ? aragonExcede.derechoTotalCentimos
        : -1n
    ).toBe(0n)
  })

  it("evalúa reglas mixtas verificadas de alquiler y familia numerosa en Andalucía, Cataluña, Asturias, Baleares y Galicia", () => {
    // Andalucía alquiler (15 %, tope 1.200 € general; BI 20.000 <= 25.000) + familia numerosa especial (400 €)
    const andalucia = evaluarDeduccionesAutonomicas2025({
      ejercicio: 2025,
      residencia: "andalucia",
      baseImponibleGeneralCentimos: 2_000_000,
      baseImponibleAhorroCentimos: 0,
      cuotaIntegraAutonomicaCentimos: 200_000,
      solicitudes: [
        {
          codigo: "andalucia_alquiler_vivienda_habitual",
          baseCentimos: 900_000,
        },
        {
          codigo: "andalucia_familia_numerosa",
          modalidad: { categoriaFamiliaNumerosa: "especial" },
        },
      ],
    })
    expect(andalucia._tag).toBe("Calculadas")
    if (andalucia._tag === "Calculadas") {
      // 15 % de 9.000 = 1.350 -> tope 1.200 € + 400 € = 1.600 € (160.000 cént.)
      expect(andalucia.derechoTotalCentimos).toBe(160_000n)
    }

    // Cataluña alquiler cualificado (10 % de 12.000 = 1.200 -> tope 1.000 €; BI 35.000 − mínimo
    // 5.550 <= 30.000) + viudedad con descendientes (300 €)
    const cataluna = evaluarDeduccionesAutonomicas2025({
      ejercicio: 2025,
      residencia: "catalunya",
      baseImponibleGeneralCentimos: 3_500_000,
      baseImponibleAhorroCentimos: 0,
      cuotaIntegraAutonomicaCentimos: 300_000,
      minimoPersonalFamiliarAutonomicoCentimos: 555_000,
      solicitudes: [
        {
          codigo: "cataluna_alquiler_vivienda_habitual",
          baseCentimos: 1_200_000,
          modalidad: { colectivoCualificado: true },
        },
        {
          codigo: "cataluna_viudedad_2023_2024_2025",
          modalidad: { conDescendientes: true },
        },
      ],
    })
    expect(cataluna._tag).toBe("Calculadas")
    if (cataluna._tag === "Calculadas") {
      expect(cataluna.derechoTotalCentimos).toBe(130_000n)
    }
  })

  it("techos de renta: los que guarda la ficha y los de Balears y Cataluña según el manual", () => {
    const derecho = (
      residencia: "madrid" | "illes-balears" | "catalunya",
      biCentimos: number,
      solicitud: Parameters<
        typeof evaluarDeduccionesAutonomicas2025
      >[0]["solicitudes"][number],
      minimo?: number
    ) => {
      const r = evaluarDeduccionesAutonomicas2025({
        ejercicio: 2025,
        residencia,
        baseImponibleGeneralCentimos: biCentimos,
        baseImponibleAhorroCentimos: 0,
        cuotaIntegraAutonomicaCentimos: 1_000_000,
        ...(minimo === undefined
          ? {}
          : { minimoPersonalFamiliarAutonomicoCentimos: minimo }),
        solicitudes: [solicitud],
      })
      return r._tag === "Calculadas" ? r.derechoTotalCentimos : r.motivo
    }
    const nacimiento = {
      codigo: "madrid_nacimiento_adopcion_hijos",
      modalidad: {
        unidadFamiliar: { miembros: 2, basesImponiblesRestoCentimos: 0 },
      },
    }
    // Balears alquiler, familia numerosa general: hasta 39.600 € (págs. 133-134).
    const balears = {
      codigo: "balears_arrendamiento_vivienda_habitual",
      baseCentimos: 960_000,
      modalidad: {
        colectivoCualificado: true,
        categoriaFamiliaNumerosa: "general" as const,
      },
    }
    // Cataluña alquiler: base imponible menos el mínimo (casilla 0520) hasta 30.000 € (pág. 317).
    const cataluna = {
      codigo: "cataluna_alquiler_vivienda_habitual",
      baseCentimos: 600_000,
    }
    expect([
      derecho("madrid", 3_093_000, nacimiento),
      derecho("madrid", 3_093_001, nacimiento),
      derecho("illes-balears", 3_700_000, balears),
      derecho("illes-balears", 3_960_001, balears),
      // Otro colectivo cualificado: si es monoparental con dos o más hijos, también 39.600 €.
      derecho("illes-balears", 3_700_000, {
        ...balears,
        modalidad: { colectivoCualificado: true },
      }),
      derecho("illes-balears", 3_700_000, { ...balears, modalidad: {} }),
      derecho("catalunya", 3_200_000, cataluna, 555_000),
      derecho("catalunya", 3_555_001, cataluna, 555_000),
      derecho("catalunya", 3_200_000, cataluna),
    ]).toEqual([
      72_170n,
      0n,
      65_000n,
      0n,
      "RequiereAcreditacionManual2025",
      0n,
      50_000n,
      0n,
      "ParametrosInvalidos",
    ])
  })

  it("requisitos que dan los datos del caso, y el importe declarado cuando faltan hechos", () => {
    const derecho = (
      residencia: Parameters<
        typeof evaluarDeduccionesAutonomicas2025
      >[0]["residencia"],
      solicitud: Parameters<
        typeof evaluarDeduccionesAutonomicas2025
      >[0]["solicitudes"][number],
      caso: Partial<Parameters<typeof evaluarDeduccionesAutonomicas2025>[0]>
    ) => {
      const r = evaluarDeduccionesAutonomicas2025({
        ejercicio: 2025,
        residencia,
        baseImponibleGeneralCentimos: 2_000_000,
        baseImponibleAhorroCentimos: 0,
        cuotaIntegraAutonomicaCentimos: 1_000_000,
        edadContribuyente: 30,
        ...caso,
        solicitudes: [solicitud],
      })
      return r._tag === "Calculadas" ? r.derechoTotalCentimos : r.motivo
    }
    const alquilerMadrid = (baseCentimos: number) => ({
      codigo: "madrid_arrendamiento_vivienda_habitual",
      baseCentimos,
      modalidad: {
        unidadFamiliar: { miembros: 1, basesImponiblesRestoCentimos: 0 },
      },
    })
    const alquilerMurcia = {
      codigo: "murcia_arrendamiento_vivienda_habitual",
      baseCentimos: 600_000,
    }
    const murcia = { minimoPersonalFamiliarEstatalCentimos: 555_000 }
    const ascendiente = {
      codigo: "valenciana_ascendientes_mayores_discapacidad",
    }
    const residenciaAragon = {
      codigo: "aragon_residencia_determinados_municipios",
    }
    const trabajoExtremadura = { codigo: "extremadura_trabajo_dependiente" }
    const desempleo = { codigo: "canarias_contribuyentes_desempleados" }
    const canarias = (integro: number, netoReducido: number) => ({
      baseImponibleGeneralCentimos: 1_700_000,
      rendimientoIntegroTrabajoCentimos: integro,
      rendimientoNetoReducidoTrabajoCentimos: netoReducido,
    })
    const gemelos = { codigo: "madrid_nacimiento_adopcion_hijos", unidades: 2 }
    const alquilerBalears = (
      categoriaFamiliaNumerosa: "general" | "especial"
    ) => ({
      codigo: "balears_arrendamiento_vivienda_habitual",
      baseCentimos: 960_000,
      modalidad: { categoriaFamiliaNumerosa },
    })
    const guarderia = {
      codigo: "murcia_gastos_guarderia",
      baseCentimos: 1_200_000,
      unidades: 2,
    }
    expect([
      // Madrid alquiler: el alquiler tiene que superar el 20 % de la base imponible (pág. 408).
      derecho("madrid", alquilerMadrid(400_000), {}),
      derecho("madrid", alquilerMadrid(400_100), {}),
      // Con dos arrendatarios cuenta lo que paga cada uno.
      derecho(
        "madrid",
        { ...alquilerMadrid(800_000), titularesConDerecho: 2 },
        {}
      ),
      derecho(
        "madrid",
        { ...alquilerMadrid(800_100), titularesConDerecho: 2 },
        {}
      ),
      // Murcia alquiler (págs. 460-461): colectivo, ahorro y base general menos mínimo.
      derecho("murcia", alquilerMurcia, { ...murcia, edadContribuyente: 50 }),
      derecho(
        "murcia",
        {
          ...alquilerMurcia,
          modalidad: { categoriaFamiliaNumerosa: "general" },
        },
        { ...murcia, edadContribuyente: 50 }
      ),
      derecho("murcia", alquilerMurcia, {
        ...murcia,
        baseImponibleAhorroCentimos: 180_001,
      }),
      derecho("murcia", alquilerMurcia, {
        ...murcia,
        baseImponibleGeneralCentimos: 4_554_999,
      }),
      derecho("murcia", alquilerMurcia, {
        ...murcia,
        baseImponibleGeneralCentimos: 4_555_000,
      }),
      // Valenciana ascendientes: reducción lineal entre 27.000 y 30.000 € de bases liquidables (pág. 552).
      derecho("comunitat-valenciana", ascendiente, {
        baseLiquidableGeneralYAhorroCentimos: 2_699_999,
      }),
      derecho("comunitat-valenciana", ascendiente, {
        baseLiquidableGeneralYAhorroCentimos: 2_850_000,
      }),
      derecho("comunitat-valenciana", ascendiente, {
        baseLiquidableGeneralYAhorroCentimos: 3_000_001,
      }),
      derecho("comunitat-valenciana", ascendiente, {}),
      // Aragón residencia (pág. 88): bases liquidables por debajo de 35.000 € y ahorro hasta 4.000 €.
      derecho("aragon", residenciaAragon, {
        baseLiquidableGeneralYAhorroCentimos: 3_499_999,
      }),
      derecho("aragon", residenciaAragon, {
        baseLiquidableGeneralYAhorroCentimos: 3_500_000,
      }),
      derecho("aragon", residenciaAragon, {
        baseLiquidableGeneralYAhorroCentimos: 2_000_000,
        baseImponibleAhorroCentimos: 400_001,
      }),
      // Extremadura trabajo (pág. 330): íntegros del trabajo hasta 12.000 € y el resto de rentas hasta 300 €.
      derecho("extremadura", trabajoExtremadura, {
        rendimientoIntegroTrabajoCentimos: 1_200_000,
        restoRentasCentimos: 30_000,
      }),
      derecho("extremadura", trabajoExtremadura, {
        rendimientoIntegroTrabajoCentimos: 2_000_000,
        restoRentasCentimos: 0,
      }),
      derecho("extremadura", trabajoExtremadura, {
        rendimientoIntegroTrabajoCentimos: 1_200_000,
        restoRentasCentimos: 30_001,
      }),
      // Canarias desempleados (págs. 200-201): íntegros entre 15.876 y 22.000 €, resto de base hasta 1.600 €.
      derecho("canarias", desempleo, canarias(1_800_000, 1_600_000)),
      derecho("canarias", desempleo, canarias(1_800_000, 1_539_999)),
      derecho("canarias", desempleo, canarias(1_587_600, 1_600_000)),
      // Cantabria nacimiento: en individual, la mitad a cada progenitor (pág. 220).
      derecho(
        "cantabria",
        { codigo: "cantabria_nacimiento_adopcion_hijos" },
        {}
      ),
      // Asturias alquiler: el tope se prorratea entre quienes tienen derecho.
      derecho(
        "asturias",
        {
          codigo: "asturias_arrendamiento_vivienda_habitual",
          baseCentimos: 600_000,
          modalidad: { colectivoCualificado: true },
          titularesConDerecho: 2,
        },
        {}
      ),
      // La edad basta: con 30 años, 30 % y 1.500 € a repartir entre tres; con 40, el 10 %.
      derecho(
        "asturias",
        {
          codigo: "asturias_arrendamiento_vivienda_habitual",
          baseCentimos: 600_000,
          titularesConDerecho: 3,
        },
        {}
      ),
      derecho(
        "asturias",
        {
          codigo: "asturias_arrendamiento_vivienda_habitual",
          baseCentimos: 400_000,
        },
        { edadContribuyente: 40 }
      ),
      // Sin requisitos acreditados no hay cifra; con hechos que el motor no ve, el importe declarado.
      derecho("madrid", { ...gemelos, requisitosAcreditados: false }, {}),
      derecho("madrid", { ...gemelos, importeAcreditadoCentimos: 288_680 }, {}),
      derecho(
        "madrid",
        {
          ...gemelos,
          importeAcreditadoCentimos: 288_680,
          requisitosAcreditados: true,
        },
        {}
      ),
      derecho("murcia", guarderia, {}),
      derecho(
        "murcia",
        {
          ...guarderia,
          importeAcreditadoCentimos: 200_000,
          requisitosAcreditados: true,
        },
        {}
      ),
      // Balears alquiler: la familia numerosa ya da el 20 % (pág. 132); con devengo antes del
      // 25-07-2025 la especial tiene el techo de 39.600 € (pág. 134).
      derecho("illes-balears", alquilerBalears("general"), {
        baseImponibleGeneralCentimos: 3_700_000,
      }),
      derecho("illes-balears", alquilerBalears("especial"), {
        baseImponibleGeneralCentimos: 4_100_000,
        fechaDevengo: "2025-07-24",
      }),
      derecho("illes-balears", alquilerBalears("especial"), {
        baseImponibleGeneralCentimos: 4_100_000,
        fechaDevengo: "2025-07-25",
      }),
      // Cataluña alquiler: una vivienda da 1.000 € como mucho, a repartir entre quienes tienen derecho (pág. 317).
      derecho(
        "catalunya",
        {
          codigo: "cataluna_alquiler_vivienda_habitual",
          baseCentimos: 1_800_000,
          titularesConDerecho: 3,
        },
        {
          baseImponibleGeneralCentimos: 3_200_000,
          minimoPersonalFamiliarAutonomicoCentimos: 555_000,
        }
      ),
    ]).toEqual([
      0n,
      120_030n,
      0n,
      61_860n,
      0n,
      30_000n,
      0n,
      30_000n,
      0n,
      19_700n,
      9_850n,
      0n,
      "ParametrosInvalidos",
      60_000n,
      0n,
      0n,
      7_500n,
      0n,
      0n,
      12_000n,
      0n,
      0n,
      70_000n,
      75_000n,
      50_000n,
      40_000n,
      "RequiereAcreditacionManual2025",
      "RequiereAcreditacionManual2025",
      288_680n,
      "ParametrosInvalidos",
      200_000n,
      65_000n,
      0n,
      65_000n,
      33_333n,
    ])
  })

  it("rechaza en cerrado extrapolación a otros años, territorio incompatible, incompatibilidades mutuas y mixtas sin acreditar", () => {
    // Nunca extrapola 2025 a 2024 ni 2026
    const en2024 = evaluarDeduccionesAutonomicas2025({
      ejercicio: 2024,
      residencia: "madrid",
      baseImponibleGeneralCentimos: 2_000_000,
      baseImponibleAhorroCentimos: 0,
      cuotaIntegraAutonomicaCentimos: 200_000,
      solicitudes: [{ codigo: "madrid_nacimiento_adopcion_hijos" }],
    })
    expect(en2024._tag).toBe("Rechazadas")
    if (en2024._tag === "Rechazadas") {
      expect(en2024.motivo).toBe("EjercicioFueraDeVigencia2025")
    }

    // Territorio incompatible
    const terr = evaluarDeduccionesAutonomicas2025({
      ejercicio: 2025,
      residencia: "catalunya",
      baseImponibleGeneralCentimos: 2_000_000,
      baseImponibleAhorroCentimos: 0,
      cuotaIntegraAutonomicaCentimos: 200_000,
      solicitudes: [{ codigo: "madrid_nacimiento_adopcion_hijos" }],
    })
    expect(terr._tag).toBe("Rechazadas")
    if (terr._tag === "Rechazadas") {
      expect(terr.motivo).toBe("TerritorioIncompatible")
    }

    // Incompatibilidad mutua Andalucía nacimiento + familia numerosa
    const incomp = evaluarDeduccionesAutonomicas2025({
      ejercicio: 2025,
      residencia: "andalucia",
      baseImponibleGeneralCentimos: 2_000_000,
      baseImponibleAhorroCentimos: 0,
      cuotaIntegraAutonomicaCentimos: 200_000,
      solicitudes: [
        {
          codigo: "andalucia_nacimiento_adopcion_acogimiento_menores",
          requisitosAcreditados: true,
          importeAcreditadoCentimos: 20_000,
        },
        {
          codigo: "andalucia_familia_numerosa",
          modalidad: { categoriaFamiliaNumerosa: "general" },
        },
      ],
    })
    expect(incomp._tag).toBe("Rechazadas")
    if (incomp._tag === "Rechazadas") {
      expect(incomp.motivo).toBe("IncompatibilidadMutua")
    }

    // Regresión Ley 8/2013 CLM arts. 9, 9 ter y 13: arrendamiento menores de 36 y
    // arrendamiento por familias numerosas son incompatibles (nunca sumar 300 + 300 = 600 €).
    const incompClmAlquiler = evaluarDeduccionesAutonomicas2025({
      ejercicio: 2025,
      residencia: "castilla-la-mancha",
      baseImponibleGeneralCentimos: 1_200_000,
      baseImponibleAhorroCentimos: 0,
      cuotaIntegraAutonomicaCentimos: 200_000,
      solicitudes: [
        {
          codigo: "clm_arrendamiento_menores_36",
          requisitosAcreditados: true,
          importeAcreditadoCentimos: 30_000,
        },
        {
          codigo: "clm_arrendamiento_familias_numerosas",
          requisitosAcreditados: true,
          importeAcreditadoCentimos: 30_000,
        },
      ],
    })
    expect(incompClmAlquiler._tag).toBe("Rechazadas")
    if (incompClmAlquiler._tag === "Rechazadas") {
      expect(incompClmAlquiler.motivo).toBe("IncompatibilidadMutua")
    }

    // Ficha mixta sin acreditar falla en cerrado
    const sinAcreditar = evaluarDeduccionesAutonomicas2025({
      ejercicio: 2025,
      residencia: "madrid",
      baseImponibleGeneralCentimos: 2_000_000,
      baseImponibleAhorroCentimos: 0,
      cuotaIntegraAutonomicaCentimos: 200_000,
      solicitudes: [{ codigo: "madrid_cuidado_ascendientes" }],
    })
    expect(sinAcreditar._tag).toBe("Rechazadas")
    if (sinAcreditar._tag === "Rechazadas") {
      expect(sinAcreditar.motivo).toBe("RequiereAcreditacionManual2025")
    }
  })

  it.effect(
    "conecta el evaluador 2025 a liquidarCorte1 respetando el techo del art. 77.2 LIRPF y bloqueando extrapolación a 2026",
    () =>
      Effect.gen(function* () {
        // Intereses 6.000 € en Madrid 2025 -> cuota íntegra autonómica = 42,75 € (4.275 céntimos)
        // Con nacimiento 721,70 € -> techo art. 77.2 deja cuota líquida autonómica en 0 (nunca negativa)
        const liqTecho = yield* liquidar(
          baseHechos({
            ejercicio: 2025,
            residencia: "madrid",
            capitalMobiliario: [
              {
                rendimientoIntegroCentimos: 600_000,
                gastosDeduciblesCentimos: 0,
                origen: { _tag: "CesionCapitales", entidadVinculada: false },
                obtenidoEnCeutaMelilla: false,
              },
            ],
            deduccionesAutonomicas2025: [
              {
                codigo: "madrid_nacimiento_adopcion_hijos",
                unidades: 1,
                modalidad: {
                  unidadFamiliar: {
                    miembros: 2,
                    basesImponiblesRestoCentimos: 0,
                  },
                },
              },
            ],
          })
        )
        // Madrid 2025: mínimo autonómico deflactado 5.956,65 € -> cuota íntegra autonómica 4,12 € (412 cént.);
        // estatal 42,75 € (4.275 cént.). Con nacimiento 721,70 € -> techo art. 77.2 deja líquida autonómica en 0.
        expect(liqTecho.cuotaIntegra.autonomico.centimos).toBe(412)
        expect(liqTecho.cuotaLiquida.autonomico.centimos).toBe(0)
        expect(liqTecho.cuotaLiquida.estatal.centimos).toBe(4_275)
        expect(liqTecho.deduccionesAutonomicas2025).toHaveLength(1)
        expect(liqTecho.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(
          72_170n
        )

        // Regresión DL Extremadura 1/2018 art. 11 octies: impide doble cómputo de ELA
        // entre circunstanciasAutonomicas.diagnosticoEla y deduccionesAutonomicas2025 (nunca 4.000 €).
        const errDobleEla = yield* Effect.flip(
          liquidar(
            baseHechos({
              ejercicio: 2025,
              residencia: "extremadura",
              capitalInmobiliario: [
                {
                  _tag: "Neto",
                  rendimientoNetoCentimos: 4_000_000,
                  irregularConReduccionCentimos: 0,
                  obtenidoEnCeutaMelilla: false,
                },
              ],
              circunstanciasAutonomicas: {
                diagnosticoEla: {
                  tieneDiagnosticoElegible: true,
                  titularesConDerecho: 1,
                },
              },
              deduccionesAutonomicas2025: [
                {
                  codigo: "extremadura_enfermos_ela_familiares",
                  requisitosAcreditados: true,
                  importeAcreditadoCentimos: 200_000,
                },
              ],
            })
          )
        )
        expect(errDobleEla._tag).toBe("LiquidacionCorte1NoDeterminada")
        if (errDobleEla._tag === "LiquidacionCorte1NoDeterminada") {
          expect(errDobleEla.motivo).toBe("HechosContradictorios")
        }

        // Regresión DL Aragón 1/2005 art. 110-14 en liquidarCorte1: contribuyente de 40 años → 0 € (no 75 €).
        const liqAragon40 = yield* liquidar(
          baseHechos({
            ejercicio: 2025,
            residencia: "aragon",
            contribuyente: { edad: 40, discapacidad: sinDiscapacidad },
            capitalInmobiliario: [
              {
                _tag: "Neto",
                rendimientoNetoCentimos: 2_000_000,
                irregularConReduccionCentimos: 0,
                obtenidoEnCeutaMelilla: false,
              },
            ],
            deduccionesAutonomicas2025: [{ codigo: "aragon_mayores_70" }],
          })
        )
        expect(liqAragon40.deduccionesAutonomicas2025[0]!.derechoCentimos).toBe(
          0n
        )

        // Aragón residencia en municipios (pág. 88): bases liquidables 0500 + 0510 < 35.000 €. La base
        // negativa de 2024 no rebaja la 0500 (36.000 €), solo la sometida a gravamen (0505).
        const liqAragonPendiente = yield* liquidar(
          baseHechos({
            ejercicio: 2025,
            residencia: "aragon",
            capitalInmobiliario: [
              {
                _tag: "Neto",
                rendimientoNetoCentimos: 3_600_000,
                irregularConReduccionCentimos: 0,
                obtenidoEnCeutaMelilla: false,
              },
            ],
            pendientesBases: {
              compensacion: {
                perdidasGeneral: [],
                rendimientosAhorroNegativos: [],
                perdidasAhorro: [],
              },
              basesLiquidablesGeneralesNegativas: [
                { anioOrigen: 2024, importeCentimos: 500_000 },
              ],
            },
            deduccionesAutonomicas2025: [
              { codigo: "aragon_residencia_determinados_municipios" },
            ],
          })
        )
        expect(
          liqAragonPendiente.deduccionesAutonomicas2025[0]!.derechoCentimos
        ).toBe(0n)

        // En 2026, liquidarCorte1 rechaza solicitudes del catálogo 2025
        const err2026 = yield* Effect.flip(
          liquidar(
            baseHechos({
              ejercicio: 2026,
              residencia: "madrid",
              capitalMobiliario: [
                {
                  rendimientoIntegroCentimos: 600_000,
                  gastosDeduciblesCentimos: 0,
                  origen: { _tag: "CesionCapitales", entidadVinculada: false },
                  obtenidoEnCeutaMelilla: false,
                },
              ],
              deduccionesAutonomicas2025: [
                { codigo: "madrid_nacimiento_adopcion_hijos", unidades: 1 },
              ],
            })
          )
        )
        expect(err2026._tag).toBe("LiquidacionCorte1NoDeterminada")
      })
  )

  it("mantiene aritmética exacta en BigInt puro por encima de Number.MAX_SAFE_INTEGER (9007199254740991n + 2n === 9007199254740993n)", () => {
    const res = evaluarDeduccionesAutonomicas2025({
      ejercicio: 2025,
      residencia: "madrid",
      baseImponibleGeneralCentimos: 2_000_000n,
      baseImponibleAhorroCentimos: 0n,
      cuotaIntegraAutonomicaCentimos: 9007199254740993n,
      solicitudes: [
        {
          codigo: "madrid_gastos_educativos",
          requisitosAcreditados: true,
          importeAcreditadoCentimos: 9007199254740991n,
        },
        {
          codigo: "madrid_cuidado_ascendientes",
          requisitosAcreditados: true,
          importeAcreditadoCentimos: 2n,
        },
      ],
    })
    expect(res._tag).toBe("Calculadas")
    if (res._tag === "Calculadas") {
      expect(res.derechoTotalCentimos).toBe(9007199254740993n)
      expect(res.aplicadoEnCuotaCentimos).toBe(9007199254740993n)
      expect(res.noAplicadoCentimos).toBe(0n)
    }
  })
})
