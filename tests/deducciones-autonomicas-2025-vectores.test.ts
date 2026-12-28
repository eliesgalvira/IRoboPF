/**
 * Vectores de las deducciones autonómicas de 2025, en euros. Los importes esperados salen de los
 * ejemplos, los límites y las fronteras del Manual Renta 2025 Parte 2 y de la norma de cada
 * comunidad, calculados a mano.
 */
import { describe, expect, it } from "@effect/vitest"

import type { Residencia } from "../lib/catalogo/esquema"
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

type Hechos = Partial<Omit<EntradaDeduccionesAutonomicas2025, "solicitudes">>
type Solicitud = Omit<SolicitudDeduccionAutonomica2025, "codigo">
type Rechazo = "ParametrosInvalidos" | "RequiereAcreditacionManual2025"
/** Lo que pide la solicitud, el importe en euros o el motivo del rechazo, y los hechos que cambian. */
type Vector = readonly [Solicitud, number | Rechazo, Hechos?]

const DECLARAR = "RequiereAcreditacionManual2025"
const INVALIDA = "ParametrosInvalidos"
const con65: DiscapacidadFiscal = { _tag: "Discapacidad65OMas" }

const e = (euros: number) => Math.round(euros * 100)

const evaluar = (
  residencia: Residencia,
  solicitudes: ReadonlyArray<SolicitudDeduccionAutonomica2025>,
  hechos: Hechos = {}
) =>
  evaluarDeduccionesAutonomicas2025({
    ejercicio: 2025,
    residencia,
    baseImponibleGeneralCentimos: e(15_000),
    baseImponibleAhorroCentimos: 0,
    cuotaIntegraAutonomicaCentimos: e(100_000),
    edadContribuyente: 40,
    discapacidadContribuyente: sinDiscapacidad,
    minimoContribuyenteEstatalCentimos: 0,
    minimoPersonalFamiliarAutonomicoCentimos: 0,
    minimoPersonalFamiliarEstatalCentimos: 0,
    minimoDescendientesAutonomicoCentimos: 0,
    minimoDescendientesEstatalCentimos: 0,
    baseLiquidableGeneralYAhorroCentimos: e(15_000),
    baseLiquidableAhorroCentimos: 0,
    soloTrabajoYActividades: true,
    deduccionesPreviasCuotaAutonomicaCentimos: 0,
    ...hechos,
    solicitudes,
  })

/** Derecho de la primera solicitud en euros, o el motivo del rechazo. */
const derecho = (...args: Parameters<typeof evaluar>) => {
  const r = evaluar(...args)
  return r._tag === "Calculadas"
    ? Number(r.deducciones[0]!.derechoCentimos) / 100
    : r.motivo
}

const base = (euros: number): Solicitud => ({ baseCentimos: e(euros) })
/** Lo pagado por una vivienda y su valor. */
const vivienda = (euros: number, valor = 149_999.99): Solicitud => ({
  ...base(euros),
  valorBienCentimos: e(valor),
})
/** Un gasto con las ayudas públicas que cubren una parte. */
const conAyuda = (euros: number, ayudas: number): Solicitud => ({
  ...base(euros),
  ayudasCentimos: e(ayudas),
})
const partidas = (
  por: Readonly<Record<string, number>>
): Pick<Solicitud, "partidas"> => ({
  partidas: Object.entries(por).map(([clase, euros]) => ({
    clase,
    baseCentimos: e(euros),
  })),
})
const personas = (
  ...lista: ReadonlyArray<PersonaSolicitud2025>
): Pick<Solicitud, "personas"> => ({ personas: lista })
const dos = { titularesConDerecho: 2 }
const zona = { modalidad: { municipioCualificado: true } }
const colectivo = { modalidad: { colectivoCualificado: true } }
const NUMEROSA_GENERAL: Solicitud = {
  modalidad: { categoriaFamiliaNumerosa: "general" },
}
const NUMEROSA_ESPECIAL: Solicitud = {
  modalidad: { categoriaFamiliaNumerosa: "especial" },
}
const familia = (miembros: number, resto: number, mas = {}) => ({
  modalidad: {
    ...mas,
    unidadFamiliar: { miembros, basesImponiblesRestoCentimos: e(resto) },
  },
})
const cuota = (...partes: ReadonlyArray<readonly [number, number]>) => ({
  inmuebles: partes.map(([numerador, denominador]) => ({
    participacion: { numerador, denominador },
  })),
})

const bi = (euros: number): Hechos => ({
  baseImponibleGeneralCentimos: e(euros),
})
const bl = (euros: number, ahorro = 0): Hechos => ({
  baseLiquidableGeneralYAhorroCentimos: e(euros) + e(ahorro),
  baseLiquidableAhorroCentimos: e(ahorro),
})
const q = (euros: number): Hechos => ({
  cuotaIntegraAutonomicaCentimos: e(euros),
})
const edad = (edadContribuyente: number): Hechos => ({ edadContribuyente })
/** Tipos medios del 8 % estatal y del 7 % autonómico sobre 20.000 €. */
const tipos: Hechos = {
  ...bl(20_000),
  baseLiquidableGeneralGravadaCentimos: e(20_000),
  cuotaGeneralEstatalCentimos: e(1_600),
  cuotaGeneralAutonomicaCentimos: e(1_400),
}
/** Sueldo íntegro, sin gastos, y otras rentas de la base general. */
const conSueldo = (integro: number, otras = 0): Hechos => ({
  ...bi(integro + otras),
  rendimientoIntegroTrabajoCentimos: e(integro),
  rendimientoNetoReducidoTrabajoCentimos: e(integro),
})
const ayudaPorTipos: ReadonlyArray<Vector> = [
  [base(1_000), 150, tipos],
  [base(500), 75, tipos],
  [base(0), 0, tipos],
  // Tipos medios con dos decimales sin redondeo: 9,61 % + 9,23 % (Manual Parte 1, ejemplo).
  [
    base(1_000),
    188.4,
    {
      ...bl(26_800),
      baseLiquidableGeneralGravadaCentimos: e(26_800),
      cuotaGeneralEstatalCentimos: e(2_575.5),
      cuotaGeneralAutonomicaCentimos: e(2_475),
    },
  ],
  // Con bases negativas de otros años, la 0500 y la 0505 llevan a tipos distintos.
  [
    base(1_000),
    DECLARAR,
    { ...tipos, baseLiquidableGeneralGravadaCentimos: e(18_000) },
  ],
  [base(1_000), INVALIDA],
]

const VECTORES: Partial<
  Record<Residencia, Readonly<Record<string, ReadonlyArray<Vector>>>>
> = {
  andalucia: {
    andalucia_familia_numerosa: [
      [NUMEROSA_GENERAL, 200, bi(25_000)],
      [NUMEROSA_ESPECIAL, 400, bi(25_000)],
      [NUMEROSA_GENERAL, 0, bi(25_000.01)],
    ],
    andalucia_alquiler_vivienda_habitual: [
      [base(5_000), 750, bi(25_000)],
      [base(10_000), 1_200],
      [{ ...base(12_000), ...colectivo }, 1_500],
      [base(5_000), 0, bi(25_000.01)],
    ],
    andalucia_inversion_acciones_participaciones_mercantiles: [
      [base(10_000), 2_000],
      [{ ...base(10_000), ...colectivo }, 5_000],
    ],
    andalucia_contribuyente_discapacidad: [
      [{}, 150, { ...bi(25_000), discapacidadContribuyente: con65 }],
      [{}, 0, { ...bi(25_000.01), discapacidadContribuyente: con65 }],
    ],
    andalucia_gastos_veterinarios_animales_compania_perros_asistencia: [
      [base(200), 60, bi(80_000)],
      [base(200), 0, bi(80_000.01)],
    ],
    andalucia_inversion_vivienda_habitual_protegida_jovenes: [
      [base(1_000), 60, { ...edad(30), ...bi(25_000) }],
      [base(1_000), 0, { ...edad(30), ...bi(25_000.01) }],
    ],
    andalucia_adopcion_internacional: [
      [{}, 600, bi(80_000)],
      [{}, 0, bi(80_000.01)],
    ],
    andalucia_conyuge_pareja_discapacidad: [
      [{}, 100, bi(25_000)],
      [{}, 0, bi(25_000.01)],
    ],
    andalucia_gastos_educativos: [
      [
        { ...personas({ gastoCentimos: e(1_000) }), ayudasCentimos: e(1_000) },
        INVALIDA,
      ],
    ],
    andalucia_asistencia_personas_discapacidad: [
      // 100 € / 3 + 20 % × 0,02 € = 33,3373 €.
      [{ ...base(0.02), titularesConDerecho: 3 }, 33.34],
    ],
  },
  aragon: {
    aragon_cuidado_personas_dependientes: [
      [{}, 150, bi(21_000)],
      [{}, 0, bi(21_000.01)],
      [{ ...zona, ...dos }, 150],
      [{ unidades: 2 }, DECLARAR],
      [
        {},
        150,
        {
          ...bi(28_950),
          minimoContribuyenteEstatalCentimos: e(5_550),
          minimoDescendientesEstatalCentimos: e(2_400),
        },
      ],
    ],
    aragon_nacimiento_adopcion_tercer_hijo_sucesivos: [
      [{ ...personas({ orden: 3 }), ...zona }, 600, bi(21_000.01)],
      [personas({ orden: 3 }), 600, bi(21_000)],
      [personas({ orden: 3 }), 500, bi(21_000.01)],
      [{ ...personas({ orden: 3 }), ...zona, ...dos }, 360, bi(21_000)],
      [personas({ orden: 2 }), 0],
    ],
    aragon_guarderia_menores_3: [
      [personas({ edad: 2, gastoCentimos: e(3_000) }), 250],
      [{ ...personas({ edad: 2, gastoCentimos: e(3_000) }), ...zona }, 300],
      [personas({ edad: 3, gastoCentimos: e(3_000) }), 125],
      [{ ...personas({ edad: 3, gastoCentimos: e(3_000) }), ...zona }, 150],
    ],
    aragon_mayores_70: [
      [{}, 75, { ...edad(70), ...bi(23_000) }],
      [{}, 0, { ...edad(70), ...bi(23_000.01) }],
      [{}, 0, edad(69)],
    ],
    aragon_arrendamiento_dacion_pago: [
      [base(1_000), 100, bi(15_000)],
      [base(1_000), 0, bi(15_000.01)],
    ],
  },
  asturias: {
    asturias_ayudas_ela: ayudaPorTipos,
    asturias_vivienda_determinados_colectivos: [
      [
        { ...base(12_000), ...dos, ...zona },
        500,
        { ...edad(35), ...bi(35_000) },
      ],
      [
        { ...base(12_000), ...dos, ...zona },
        0,
        { ...edad(35), ...bi(35_000.01) },
      ],
      [{ ...base(12_000), valorBienCentimos: e(250_000) }, 500, edad(35)],
      [{ ...base(12_000), valorBienCentimos: e(250_000.01) }, 0, edad(35)],
      [{ ...base(12_000), ...zona }, 500, edad(40)],
      [{ ...base(12_000), valorBienCentimos: e(1) }, 0, edad(40)],
      // Con 36 cumplidos en el año, la web da derecho y el Manual no.
      [{ ...base(12_000), valorBienCentimos: e(200_000) }, DECLARAR, edad(36)],
    ],
    asturias_vivienda_protegida: [
      [{ ...base(6_000), ...colectivo }, 5_000],
      [
        {
          ...base(4_000),
          ...colectivo,
          ...dos,
          gastoTotalCentimos: e(8_000),
        },
        2_500,
      ],
      [base(1_500), 1_000],
      [base(300), 300],
      [
        {
          ...base(2_000),
          ...colectivo,
          ...dos,
          gastoTotalCentimos: e(8_000),
        },
        DECLARAR,
      ],
    ],
    asturias_arrendamiento_vivienda_habitual: [
      [base(1_000), 100, bi(35_000)],
      [base(10_000), 500],
      [base(1_000), 300, edad(36)],
      [base(10_000), 1_500, edad(36)],
      [base(1_000), 0, bi(35_000.01)],
    ],
    asturias_familias_numerosas: [
      [NUMEROSA_GENERAL, 1_000, bi(80_000)],
      [NUMEROSA_ESPECIAL, 2_000],
      [colectivo, 1_000, bi(35_000)],
      [colectivo, 0, bi(35_000.01)],
    ],
    asturias_acogimiento_familiar_menores: [
      [personas({ dias: 183 }), 500],
      [personas({ dias: 182 }), 250],
      [personas({ dias: 91 }), 250],
      [personas({ dias: 90 }), 0],
    ],
    asturias_cuidado_descendientes_hasta_25: [
      [personas({ edad: 25 }), 600, bi(35_000)],
      [personas({ edad: 26 }), DECLARAR],
      [personas({ edad: 25 }), 0, bi(35_000.01)],
    ],
    asturias_centros_cero_tres: [
      // 15 % × 100,04 € / 2 = 7,503 €: el único redondeo es el final.
      [{ ...personas({ edad: 1, gastoCentimos: 10_004 }), ...dos }, 7.5],
      [personas({ edad: 1, gastoCentimos: e(1_000) }), 150, bi(26_000)],
      [personas({ edad: 1, gastoCentimos: e(5_000) }), 500],
      [personas({ edad: 1, gastoCentimos: e(5_000) }), 0, bi(26_000.01)],
      [
        { ...personas({ edad: 1, gastoCentimos: e(1_000) }), ...zona },
        300,
        bi(35_000),
      ],
      [{ ...personas({ edad: 1, gastoCentimos: e(5_000) }), ...zona }, 1_000],
      [
        { ...personas({ edad: 1, gastoCentimos: e(5_000) }), ...zona },
        0,
        bi(35_000.01),
      ],
    ],
    asturias_gastos_vitales_hasta_35: [
      [base(3_000), 2_000, { ...edad(25), ...bi(28_000) }],
      [base(3_000), 1_500, edad(30)],
      [base(3_000), 1_000, edad(35)],
      [base(3_000), DECLARAR, edad(31)],
      [base(3_000), 0, edad(37)],
      [base(3_000), 0, { ...edad(25), ...bi(28_000.01) }],
    ],
    asturias_libros_texto_material_escolar: [
      [personas({ gastoCentimos: e(200) }), 50, bi(6_500)],
      [personas({ gastoCentimos: e(200) }), 37.5, bi(6_500.01)],
      [personas({ gastoCentimos: e(200) }), 37.5, bi(10_000)],
      [personas({ gastoCentimos: e(200) }), 25, bi(10_000.01)],
      [
        { ...personas({ gastoCentimos: e(200) }), ...NUMEROSA_GENERAL },
        75,
        bi(26_000),
      ],
      [personas({ gastoCentimos: e(200) }), 0, bi(26_000.01)],
    ],
    asturias_transporte_publico_despoblamiento: [
      [base(200), 100, bi(35_000)],
      [personas({ gastoCentimos: e(1_000) }), 100],
      [personas({ gastoCentimos: e(4_000) }), 300],
      [base(200), 0, bi(35_000.01)],
    ],
    asturias_traslado_domicilio_fiscal_motivos_laborales: [
      [base(1_000), 150],
      [base(20_000), 1_000],
      [{ ...base(20_000), ...colectivo }, 2_000],
    ],
    asturias_familias_monoparentales: [
      [{}, 500, bi(45_000)],
      [{}, 0, bi(45_000.01)],
    ],
    asturias_segundo_sucesivos_hijos_concejos_despoblamiento: [
      [{}, 300, bi(35_000)],
      [{}, 0, bi(35_000.01)],
    ],
    asturias_autonomos_concejos_despoblamiento: [
      [{}, 1_000, bi(35_000)],
      [{}, 0, bi(35_000.01)],
    ],
    asturias_enfermedad_celiaca: [
      [{}, 100, bi(35_000)],
      [{}, 0, bi(35_000.01)],
    ],
    asturias_acogimiento_no_remunerado_mayores_65: [
      [{}, 500, bi(26_000)],
      [{}, 0, bi(26_000.01)],
    ],
    asturias_emancipacion_jovenes_hasta_35: [
      [base(2_000), 1_000, edad(35)],
      [base(2_000), 0, edad(36)],
    ],
    asturias_certificacion_gestion_forestal_sostenible: [
      [conAyuda(2_000, 1_000), 300],
    ],
    asturias_vehiculos_electricos: [[conAyuda(30_000, 10_000), 3_000]],
  },
  "illes-balears": {
    balears_inversion_entidades_nuevas_reciente_creacion: [
      [partidas({ cualificada: 1_000 }), 500],
      [base(10_000), 3_000],
      [base(30_000), 6_000],
      [{ ...base(30_000), ...colectivo }, 12_000],
      [partidas({ ordinaria: 20_000, cualificada: 20_000 }), 12_000],
      [{ ...base(10_000), ...dos }, INVALIDA],
    ],
    balears_mecenazgo_cultural_cientifico_tecnologico: [
      [{ ...base(1_000), ...colectivo }, 250, bi(50_000)],
      [{ ...base(6_000), ...colectivo }, 1_200, bi(50_000)],
      [base(1_000), 150, bi(33_000)],
      [base(1_000), 0, bi(33_000.01)],
      [base(5_000), 660, bi(30_000)],
      [
        {
          partidas: [
            { clase: "cesion_corta", baseCentimos: e(200_000), dias: 73 },
          ],
        },
        132,
      ],
      [
        {
          partidas: [
            { clase: "cesion_corta", baseCentimos: e(36_500), dias: 100 },
          ],
        },
        DECLARAR,
        { ...bi(30_000), fechaDevengo: "2025-07-19" },
      ],
    ],
    balears_mecenazgo_deportivo: [
      [base(1_000), 0, bi(33_000.01)],
      [base(1_000), 150, bi(33_000)],
      [base(6_000), 660, bi(30_000)],
      [
        {
          partidas: [
            { clase: "cesion_corta", baseCentimos: e(36_500), dias: 100 },
          ],
        },
        60,
      ],
      [
        {
          partidas: [
            { clase: "cesion_corta", baseCentimos: e(200_000), dias: 73 },
          ],
        },
        132,
      ],
    ],
    balears_arrendamiento_vivienda_habitual: [
      [base(1_000), 150, bi(33_000)],
      [base(5_000), 530],
      [{ ...base(1_000), ...colectivo }, 200],
      [{ ...base(5_000), ...NUMEROSA_GENERAL }, 650, bi(39_600)],
      [{ ...base(5_000), ...NUMEROSA_GENERAL }, 0, bi(39_600.01)],
      [{ ...base(5_000), ...NUMEROSA_ESPECIAL }, 650, bi(42_900)],
      [{ ...base(5_000), ...NUMEROSA_ESPECIAL }, 0, bi(42_900.01)],
    ],
    balears_conciliacion_menores_6: [
      [{ ...base(1_000), ...personas({ dias: 365 }) }, 400],
      [{ ...base(1_000), ...personas({ dias: 365 }) }, 500, edad(35)],
      [{ ...base(5_000), ...personas({ dias: 365 }) }, 900, edad(35)],
      [{ ...base(5_000), ...personas({ dias: 73 }) }, 132],
      [{ ...base(5_000), ...personas({ dias: 200 }, { dias: 170 }) }, 660],
      [
        { ...base(5_000), ...personas({ dias: 365 }, { dias: 365 }), ...dos },
        330,
      ],
    ],
    balears_declarantes_discapacidad_o_descendientes_discapacidad: [
      [personas({ discapacidad: discapacidad33a64() }), 88, bi(33_000)],
      [personas({ discapacidad: con65 }), 165],
      [personas({ discapacidad: con65 }), 0, bi(33_000.01)],
    ],
    balears_vivienda_ocupada_ilegalmente_suspension_lanzamiento: [
      [base(1_000), 400, bi(33_000)],
      [base(2_000), 500],
      [base(1_000), 0, bi(33_000.01)],
    ],
    balears_mejora_sostenibilidad_vivienda: [
      [base(1_000), 500, bi(33_000)],
      [base(12_000), 5_000],
      [base(1_000), 0, bi(33_000.01)],
    ],
    balears_fomento_autoocupacion: [
      [{}, 1_000, bi(33_000)],
      [{}, 0, bi(33_000.01)],
    ],
    balears_plazas_dificil_cobertura: [
      [base(1_000), 400, bi(33_000)],
      [base(6_000), 2_000, bi(33_000)],
      [base(6_000), 1_000, bi(33_000.01)],
      [base(6_000), 0, bi(52_800.01)],
    ],
    balears_gastos_mayores_65_discapacidad: [
      [base(1_000), 400, bi(33_000)],
      [base(1_000), 0, bi(33_000.01)],
    ],
  },
  canarias: {
    canarias_adecuacion_vivienda_discapacidad: [
      [
        {
          ...conAyuda(10_000, 5_000),
          ...personas({ edad: 40, discapacidad: con65 }),
        },
        700,
      ],
      [
        {
          ...base(20_000),
          ...dos,
          ...personas({ edad: 50, discapacidad: con65 }),
        },
        1_050,
      ],
      [
        { ...base(20_000), ...personas({ edad: 70, discapacidad: con65 }) },
        2_700,
      ],
      [
        { ...base(20_000), ...personas({ edad: 70, discapacidad: con65 }) },
        150,
        q(1_000),
      ],
      [
        {
          ...base(20_000),
          ...personas({ edad: 70, discapacidad: discapacidad33a64() }),
        },
        INVALIDA,
      ],
    ],
    canarias_alquiler_vivienda_habitual: [
      [base(5_000), 760, { ...edad(75), ...bi(46_455) }],
      [base(5_000), 0, { ...edad(75), ...bi(46_455.01) }],
      [base(2_000), 0, bi(20_000)],
      [base(2_000.01), 480, bi(20_000)],
      [base(5_000), 740, bi(20_000)],
      [{ ...base(2_100), ayudasCentimos: e(200) }, DECLARAR, bi(20_000)],
    ],
    canarias_donaciones_fines_culturales_deportivos_investigacion_docencia: [
      [{ ...partidas({ a: 1_000 }), ...dos }, INVALIDA],
      [partidas({ d: 60_000 }), 7_500, q(200_000)],
      [partidas({ e: 60_000 }), 7_500, q(200_000)],
      [partidas({ f: 60_000 }), 7_500, q(200_000)],
      [partidas({ b: 4_000 }), 450, q(30_000)],
      [partidas({ b: 4_000, c: 4_000 }), 900, q(30_000)],
      [partidas({ a: 60_000 }), 7_500, q(200_000)],
      [partidas({ f: 3_000 }), 50, q(1_000)],
    ],
    canarias_estudios_educacion_superior: [
      [
        personas({ edad: 20, clase: "otra_isla" }),
        1_800,
        { ...q(6_000), ...bi(46_455), ...bl(37_062) },
      ],
      [
        personas({ edad: 20, clase: "otra_isla" }),
        1_920,
        { ...q(6_000), ...bi(46_455), ...bl(37_061.99) },
      ],
      [
        personas({ edad: 20, clase: "otra_isla" }),
        0,
        { ...q(6_000), ...bi(46_455.01), ...bl(37_062) },
      ],
      [{ ...personas({ edad: 20, clase: "misma_isla" }), ...dos }, 450],
      [
        personas({ edad: 20, clase: "otra_isla" }),
        800,
        { ...q(2_000), ...bl(38_000) },
      ],
      [personas({ edad: 25, clase: "otra_isla" }), 0],
      // Dos hijos, uno compartido.
      [
        personas(
          { edad: 20, clase: "misma_isla" },
          { edad: 22, clase: "misma_isla", titularesConDerecho: 2 }
        ),
        1_350,
      ],
    ],
    canarias_rehabilitacion_energetica_vivienda: [
      [conAyuda(10_000, 5_000), 600],
      [base(1_000), 120],
      [base(8_000), 840],
      [base(7_000), 200, q(2_000)],
      [base(2_000), 240],
      [{ ...base(8_000), ...dos }, DECLARAR],
      [{ ...base(6_000), ...dos }, 360],
    ],
    canarias_traslado_residencia_otra_isla_trabajo: [
      [{ ejercicioOrigen: 2025 }, 300, { ...q(400), ...bi(46_455) }],
      [{ ejercicioOrigen: 2025 }, 0, { ...q(400), ...bi(46_455.01) }],
      [
        {
          ejercicioOrigen: 2024,
          cifraAnteriorCentimos: e(45_500),
          cuotaTrabajoActividadesCentimos: e(120),
        },
        120,
        { ...q(400), soloTrabajoYActividades: false },
      ],
      [
        { ejercicioOrigen: 2024, cifraAnteriorCentimos: e(45_500.01) },
        0,
        q(400),
      ],
      [
        { ejercicioOrigen: 2025 },
        INVALIDA,
        { ...q(400), soloTrabajoYActividades: false },
      ],
      [{ ejercicioOrigen: 2023 }, INVALIDA],
    ],
    canarias_familia_numerosa: [
      [NUMEROSA_GENERAL, 597],
      [NUMEROSA_ESPECIAL, 796],
      [
        {
          modalidad: {
            categoriaFamiliaNumerosa: "general",
            discapacidad65: true,
          },
        },
        1_326,
      ],
      [
        {
          modalidad: {
            categoriaFamiliaNumerosa: "especial",
            discapacidad65: true,
          },
        },
        1_459,
      ],
    ],
    canarias_gasto_enfermedad: [
      [conAyuda(1_000, 500), 60],
      [base(1_000), 120],
      [base(10_000), 500],
      [base(10_000), 600, edad(65)],
      [base(10_000), 150, { ...edad(65), ...bi(46_455.01) }],
    ],
    canarias_contribuyentes_desempleados: [
      [{}, 0, conSueldo(15_876)],
      [{}, 120, conSueldo(15_876.01)],
      [{}, 120, conSueldo(22_000)],
      [{}, 0, conSueldo(22_000.01)],
      [{}, 120, conSueldo(20_000, 1_600)],
      [{}, 0, conSueldo(20_000, 1_600.01)],
    ],
    canarias_restauracion_bienes_interes_cultural: [
      [conAyuda(10_000, 5_000), 500],
    ],
    canarias_estudios_no_superiores: [[conAyuda(200, 100), 100]],
    canarias_inversion_vivienda_habitual: [[conAyuda(6_000, 2_000), 200]],
    canarias_arrendamiento_dacion_pago: [[conAyuda(4_000, 1_000), 750]],
    canarias_adecuacion_inmueble_arrendamiento: [[conAyuda(1_000, 400), 60]],
    canarias_primas_seguro_impago_arrendamientos: [[conAyuda(120, 40), 60]],
    canarias_familiares_dependientes_discapacidad: [
      [{ ...conAyuda(1_000, 500), unidades: 0 }, 100],
    ],
    canarias_cuotas_seguridad_social_empleados_hogar: [
      [conAyuda(1_000, 500), 100],
    ],
  },
  cantabria: {
    cantabria_donativos_fundaciones_fondo_cantabria_coopera_discapacidad: [
      [
        {
          ...partidas({ general: 1_000 }),
          basesEstatalesDonativosCentimos: e(200),
        },
        120,
        bl(10_000),
      ],
      [
        {
          ...partidas({ fondo: 1_000 }),
          basesEstatalesDonativosCentimos: e(200),
        },
        96,
        bl(10_000),
      ],
      [
        {
          ...partidas({ general: 400, fondo: 300 }),
          basesEstatalesDonativosCentimos: e(200),
        },
        96,
        bl(10_000),
      ],
      [
        {
          ...partidas({ general: 400 }),
          basesEstatalesDonativosCentimos: e(1_000),
        },
        0,
        bl(10_000),
      ],
      [
        {
          ...partidas({ general: 600, fondo: 600 }),
          basesEstatalesDonativosCentimos: e(200),
        },
        DECLARAR,
        bl(10_000),
      ],
    ],
    cantabria_inversiones_donaciones_economia_social: [
      [partidas({ socio: 1_000 }), 200],
      [partidas({ actividad: 1_000 }), 500],
      [partidas({ difusion: 1_000 }), 250],
      [partidas({ socio: 4_000, actividad: 4_000, difusion: 4_000 }), 3_000],
    ],
    cantabria_gastos_educacion: [
      [{ ...partidas({ libros: 80, idiomas: 200 }), ...dos }, 55],
      [{ ...partidas({ libros: 250 }), ...dos }, 100],
      [{ ...partidas({ idiomas: 400 }), ...dos }, 30],
      [partidas({ idiomas: 400 }), DECLARAR],
    ],
    cantabria_obras_mejora: [
      [conAyuda(5_000, 3_000), 300],
      [base(4_000), 600],
      [base(12_000), 1_000],
      [base(12_000), 1_500, { discapacidadContribuyente: con65 }],
      [{ ...base(4_000), saldoAnteriorCentimos: e(700) }, 1_000],
    ],
    cantabria_traslado_residencia_motivos_laborales_despoblamiento: [
      [{ ejercicioOrigen: 2025 }, 500, q(700)],
      [{ ejercicioOrigen: 2024 }, 230, q(230)],
      [{ ejercicioOrigen: 2023 }, INVALIDA],
      [{ ejercicioOrigen: 2025 }, 0, q(0)],
    ],
    cantabria_traslado_estudios_despoblamiento: [
      [{ ...personas({ edad: 24 }, { edad: 20 }), ...dos }, 200],
      [{ ...personas({ edad: 25 }), ...dos }, 0],
    ],
    cantabria_gastos_enfermedad: [
      [base(4_000), 400],
      [base(7_000), 500],
      [base(7_000), 600, { discapacidadContribuyente: con65 }],
    ],
  },
  catalunya: {
    cataluna_obligacion_declarar_mas_de_un_pagador: (
      [
        [1_600, 15_876, 0],
        [1_600, 15_876.01, 200],
        [1_600, 22_000, 200],
        [1_600, 22_000.01, 0],
        [1_500, 18_000, 0],
        [1_500.01, 18_000, 200],
        [2_500, 18_000, 0, "2025-01-22"],
        [2_500.01, 18_000, 200, "2025-01-22"],
        [1_500.01, 18_000, 200, "2025-01-23"],
      ] as const
    ).map(([otros, integro, esperado, fechaDevengo = "2025-12-31"]) => [
      base(otros),
      esperado,
      {
        ...q(1_500),
        cuotaIntegraEstatalCentimos: e(1_300),
        rendimientoIntegroTrabajoCentimos: e(integro),
        fechaDevengo,
      },
    ]),
    cataluna_alquiler_vivienda_habitual: [
      [base(4_000), 400, bi(30_000)],
      [base(6_000), 500],
      [{ ...base(9_000), ...colectivo }, 900],
      [{ ...base(20_000), ...colectivo }, 1_000],
      [{ ...base(20_000), ...colectivo, ...dos }, 500],
      [base(4_000), 0, bi(30_000.01)],
    ],
    cataluna_viudedad_2023_2024_2025: [
      [{}, 150],
      [{ modalidad: { conDescendientes: true } }, 300],
    ],
  },
  "castilla-la-mancha": {
    clm_adquisicion_rehabilitacion_vivienda_zonas_rurales: [
      [{ ...base(15_000), saldoBaseCentimos: e(100_000) }, 1_800],
      [{ ...base(2_000), saldoBaseCentimos: e(100_000) }, 300],
      [{ ...base(15_000), saldoBaseCentimos: e(2_000) }, 300],
      [base(15_000), INVALIDA],
    ],
    clm_libros_idiomas_otros_gastos_educacion: [
      [partidas({ otros: 100 }), 15, bi(6_500)],
      ...(
        [
          [6_500, 90],
          [6_500.01, 65],
          [10_000, 65],
          [10_000.01, 40],
          [12_500, 40],
          [12_500.01, 0],
        ] as const
      ).map(
        ([renta, esperado]): Vector => [
          { ...partidas({ libros: 200 }), ayudasCentimos: e(10) },
          esperado,
          bi(renta),
        ]
      ),
      ...(
        [
          [30_000, 140],
          [30_000.01, 0],
        ] as const
      ).map(
        ([renta, esperado]): Vector => [
          {
            ...partidas({ libros: 200 }),
            ayudasCentimos: e(10),
            modalidad: { categoriaFamiliaNumerosa: "general" },
          },
          esperado,
          bi(renta),
        ]
      ),
      [
        { ...partidas({ libros: 180, otros: 200 }), unidades: 2 },
        200,
        bi(6_000),
      ],
    ],
    clm_residencia_zonas_rurales: (
      [
        ["extrema", 1_999, 500],
        ["extrema", 2_000, 400],
        ["intensa", 1_999, 400],
        ["intensa", 4_999, 300],
        ["intensa", 5_000, 0],
        ["riesgo", 1_999, 300],
        ["riesgo", 2_000, 200],
        ["agricola", 1_900, 300],
        ["agricola", 2_000, 0],
      ] as const
    ).map(([clase, habitantesMunicipio, esperado]) => [
      { clase, habitantesMunicipio },
      esperado,
      q(2_000),
    ]),
    clm_traslado_vivienda_habitual: [
      [{ ejercicioOrigen: 2025 }, 500, { ...q(900), ...bl(22_945.99) }],
      [{ ejercicioOrigen: 2025 }, 0, { ...q(900), ...bl(22_946) }],
      [{ ejercicioOrigen: 2025 }, 240, { ...q(240), ...bl(12_000) }],
      [{ ejercicioOrigen: 2023 }, INVALIDA],
      [
        { ejercicioOrigen: 2024, cifraAnteriorCentimos: e(20_000) },
        500,
        { ...q(900), ...bl(20_000) },
      ],
      [
        { ejercicioOrigen: 2024, cifraAnteriorCentimos: e(20_000) },
        DECLARAR,
        { ...q(900), ...bl(23_000) },
      ],
    ],
    clm_familia_numerosa: [
      [NUMEROSA_GENERAL, 200, bi(27_000)],
      [NUMEROSA_ESPECIAL, 400],
      [
        {
          modalidad: {
            categoriaFamiliaNumerosa: "general",
            discapacidad65: true,
          },
        },
        300,
      ],
      [
        {
          modalidad: {
            categoriaFamiliaNumerosa: "especial",
            discapacidad65: true,
          },
        },
        900,
      ],
      [NUMEROSA_GENERAL, 0, bi(27_000.01)],
    ],
    clm_arrendamiento_menores_36: [
      [base(2_000), 300, { ...edad(35), ...bi(12_500) }],
      [base(5_000), 500, { ...edad(35), ...bi(12_500) }],
      [{ ...base(2_000), ...zona }, 400, { ...edad(35), ...bi(12_500) }],
      [{ ...base(5_000), ...zona }, 612, { ...edad(35), ...bi(12_500) }],
    ],
  },
  "castilla-y-leon": {
    cyl_cuidado_hijos_menores: [
      [{ ...base(1_000), clase: "hogar" }, 300],
      [{ ...base(2_000), clase: "hogar" }, 322, bi(18_900)],
      [{ ...base(2_000), clase: "hogar" }, 0, bi(18_900.01)],
      [{ ...base(1_000), clase: "hogar", ayudasCentimos: e(800) }, 200],
      [
        {
          ...base(2_000),
          clase: "centro",
          ayudasCentimos: e(100),
          deduccionEstatalMismaBaseCentimos: e(300),
        },
        1_020,
      ],
      [{ ...base(400), clase: "centro" }, 400],
    ],
    cyl_arrendamiento_vivienda_jovenes: [
      [base(1_000), 200, edad(35)],
      [{ ...base(1_000), ...zona }, 250, edad(35)],
      [base(3_000), 459, { ...edad(35), ...bi(18_900) }],
      [base(3_000), 0, { ...edad(35), ...bi(18_900.01) }],
      [{ ...base(3_000), ...zona }, 612, edad(35)],
      [{ ...base(1_000), ayudasCentimos: e(900) }, 100, edad(35)],
      [base(3_000), 0, edad(36)],
    ],
    cyl_fomento_emprendimiento: [
      [base(20_000), 4_000],
      [base(60_000), 10_000],
      [base(50_000), 10_000],
    ],
    cyl_movilidad_sostenible: [
      [{ ...base(10_000), valorBienCentimos: e(10_000) }, 1_500],
      [{ ...base(40_000), valorBienCentimos: e(40_000) }, 4_000],
      [{ ...base(40_000.01), valorBienCentimos: e(40_000.01) }, 0],
      [
        {
          ...base(20_000),
          valorBienCentimos: e(20_000),
          deduccionEstatalMismaBaseCentimos: e(1_500),
        },
        2_500,
      ],
      [{ ...base(20_000), ...dos, valorBienCentimos: e(40_000) }, 2_000],
      [
        {
          ...base(20_000),
          ...dos,
          valorBienCentimos: e(40_000),
          deduccionEstatalMismaBaseCentimos: e(1_500),
        },
        DECLARAR,
      ],
    ],
    cyl_recuperacion_patrimonio_historico_cultural_natural: [
      [base(3_000), 300, { ...bi(18_900), ...bl(20_000) }],
      [base(3_000), 0, { ...bi(18_900.01), ...bl(20_000) }],
      [base(1_000), 150, bl(20_000)],
    ],
    cyl_vivienda_jovenes_medio_rural: [
      [vivienda(11_000), 1_500, { ...edad(35), ...bi(18_900) }],
      [vivienda(11_000), 0, { ...edad(35), ...bi(18_900.01) }],
      [vivienda(4_000), 600, edad(35)],
      [vivienda(4_000), 0, edad(36)],
      // «Menor de 150.000 euros» (pág. 295).
      [vivienda(4_000, 150_000), 0, edad(35)],
      [base(4_000), INVALIDA, edad(35)],
      [{ ...vivienda(4_000), ayudasCentimos: e(1_000) }, INVALIDA, edad(35)],
    ],
    cyl_vivienda_nueva_construccion: [
      [{ ...base(10_000), ejercicioOrigen: 2021 }, 678],
      [{ ...base(10_000), ejercicioOrigen: 2020 }, INVALIDA],
      [{ ...base(2_000), ejercicioOrigen: 2025 }, 150],
    ],
    cyl_familia_numerosa: [
      [{ modalidad: { numeroHijos: 3 } }, 600],
      [{ modalidad: { numeroHijos: 4 } }, 1_500],
      [{ modalidad: { numeroHijos: 5 } }, 2_500],
      [{ modalidad: { numeroHijos: 7 } }, 4_500],
      [{ modalidad: { numeroHijos: 3, discapacidad65: true } }, 1_200],
    ],
  },
  extremadura: {
    extremadura_ayudas_subvenciones_ela: ayudaPorTipos,
    extremadura_rehabilitacion_viviendas_zonas_rurales_alquiler: [
      [
        {
          ...conAyuda(8_000, 3_000),
          saldoBaseCentimos: e(180_000),
          diasContrato: 365,
        },
        750,
      ],
      [
        {
          ...base(12_000),
          saldoBaseCentimos: e(180_000),
          diasContrato: 365,
        },
        1_356,
      ],
      [
        { ...base(4_000), saldoBaseCentimos: e(180_000), diasContrato: 365 },
        600,
      ],
      [
        { ...base(5_000), saldoBaseCentimos: e(180_000), diasContrato: 292 },
        600,
      ],
    ],
    extremadura_vivienda_jovenes_victimas_terrorismo: [
      [
        { ...base(10_000), clase: "general" },
        271.2,
        { ...edad(35), ...bi(19_000) },
      ],
      [
        { ...base(10_000), clase: "general" },
        0,
        { ...edad(35), ...bi(19_000.01) },
      ],
      [
        { ...base(10_000), clase: "rural", ...zona },
        452,
        { ...edad(35), ...bi(28_000) },
      ],
      [
        {
          ...base(10_000),
          clase: "rural",
          modalidad: {
            municipioCualificado: true,
            categoriaFamiliaNumerosa: "general",
          },
        },
        452,
        { ...edad(35), ...bi(50_000) },
      ],
      [{ ...base(10_000), clase: "general" }, 0, edad(36)],
      // Las víctimas del terrorismo no tienen límite de edad.
      [{ ...base(10_000), clase: "general", ...colectivo }, 271.2, edad(60)],
    ],
    extremadura_vivienda_zonas_rurales: [
      [{ ...conAyuda(8_000, 3_000), saldoBaseCentimos: e(180_000) }, 500],
      [{ ...base(10_000), saldoBaseCentimos: e(180_000) }, 904],
      [{ ...base(4_000), saldoBaseCentimos: e(180_000) }, 400],
      [{ ...base(6_000), saldoBaseCentimos: e(3_000) }, 300],
    ],
    extremadura_trabajo_dependiente: [
      [
        {},
        75,
        {
          restoRentasCentimos: e(300),
          rendimientoIntegroTrabajoCentimos: e(12_000),
        },
      ],
      [
        {},
        0,
        {
          restoRentasCentimos: e(300.01),
          rendimientoIntegroTrabajoCentimos: e(12_000),
        },
      ],
      [
        {},
        0,
        {
          restoRentasCentimos: e(300),
          rendimientoIntegroTrabajoCentimos: e(12_000.01),
        },
      ],
    ],
  },
  galicia: {
    galicia_adecuacion_inmueble_vacio_arrendamiento: [
      [
        {
          ...base(5_000),
          saldoBaseCentimos: e(9_000),
          valorBienCentimos: e(250_000),
        },
        450,
      ],
      [
        {
          ...base(2_000),
          gastoTotalCentimos: e(5_000),
          saldoBaseCentimos: e(9_000),
          valorBienCentimos: e(250_000),
        },
        180,
      ],
      [
        {
          ...base(5_000),
          saldoBaseCentimos: e(9_000),
          valorBienCentimos: e(250_000.01),
        },
        0,
      ],
      [
        {
          ...base(12_000),
          unidades: 3,
          saldoBaseCentimos: e(9_000),
          valorBienCentimos: e(1),
        },
        DECLARAR,
      ],
    ],
    galicia_arrendamiento_viviendas_vacias: [
      [{ ...cuota([1, 1]), viviendasEnTitularidad: 2 }, 500],
      [{ ...cuota([3, 5]), viviendasEnTitularidad: 2 }, 300],
      [{ ...cuota([1, 1], [1, 1]), viviendasEnTitularidad: 3 }, 1_000],
      // Cuatro viviendas dan derecho si una es la habitual.
      [{ ...cuota([1, 1]), viviendasEnTitularidad: 4 }, DECLARAR],
      [{ ...cuota([1, 1]), viviendasEnTitularidad: 5 }, 0],
    ],
    galicia_ayudas_deportistas_alto_nivel: ayudaPorTipos,
    galicia_ayudas_ela_fenotipos: ayudaPorTipos,
    galicia_ayudas_incendios_peifoga_2025: ayudaPorTipos,
    galicia_ayudas_talidomida: ayudaPorTipos,
    galicia_inversion_entidades_nuevas_financiacion: [
      [partidas({ cualificada: 10_000 }), 4_500],
      [base(10_000), 3_000],
      [base(100_000), 20_000],
      [{ ...base(100_000), ...colectivo }, 35_000],
      [partidas({ ordinaria: 100_000, cualificada: 100_000 }), 55_000],
    ],
    galicia_inversion_mab: [
      [{ partidas: [{ ejercicio: 2025, baseCentimos: e(8_000) }] }, 300],
      [{ partidas: [{ ejercicio: 2025, baseCentimos: e(40_000) }] }, 1_000],
      [
        {
          partidas: [
            { ejercicio: 2025, baseCentimos: e(40_000) },
            { ejercicio: 2022, baseCentimos: e(8_000) },
          ],
        },
        1_300,
      ],
      // El límite es de cada ejercicio, no de cada inversión.
      [
        {
          partidas: [
            { ejercicio: 2025, baseCentimos: e(20_000) },
            { ejercicio: 2025, baseCentimos: e(20_000) },
          ],
        },
        1_000,
      ],
      [{ partidas: [{ ejercicio: 2021, baseCentimos: e(8_000) }] }, INVALIDA],
    ],
    galicia_inversion_proyectos_especial_interes: [
      [{ ...base(12_000), saldoBaseCentimos: e(12_000) }, 2_000],
      [{ ...base(12_000), saldoBaseCentimos: e(10_000) }, 2_000],
      [{ ...base(5_000), saldoBaseCentimos: e(2_000) }, 400],
      [
        { ...base(24_000), saldoBaseCentimos: e(20_000), unidades: 2 },
        DECLARAR,
      ],
    ],
    galicia_libros_texto_material_escolar: [
      [
        personas({ partidas: [{ clase: "deportivo", baseCentimos: e(200) }] }),
        22.5,
      ],
      [personas(partidas({ libros: 800 })), 105],
      [{ ...personas(partidas({ libros: 500 })), ...dos }, 52.5],
      [personas(partidas({ deportivo: 200, material: 200 })), 45],
      // Dos hijos: 15 % × (100 + 100). Entre los dos no pasan de 300 € de material (pág. 400).
      [personas(partidas({ material: 100 }), partidas({ material: 100 })), 30],
      [
        personas(partidas({ material: 200 }), partidas({ material: 200 })),
        DECLARAR,
      ],
    ],
    galicia_obras_eficiencia_energetica: [
      [
        { ...partidas({ obra: 10_000, certificado: 200 }), ...cuota([1, 1]) },
        1_500,
      ],
      [
        {
          ...partidas({ obra: 6_000, certificado: 100 }),
          ...cuota([1, 2]),
          gastoTotalCentimos: e(10_000),
        },
        825,
      ],
      // Sin el total, la obra la pagó entera el contribuyente y solo cuenta su cuota (pág. 387).
      [{ ...partidas({ obra: 5_000 }), ...cuota([1, 2]) }, 375],
      [
        {
          ...partidas({ obra: 6_000 }),
          ...cuota([1, 2]),
          gastoTotalCentimos: e(5_000),
        },
        INVALIDA,
      ],
      [{ ...partidas({ obra: 2_000 }), ...cuota([1, 1]) }, 300],
    ],
    galicia_familia_numerosa: [
      [
        { modalidad: { categoriaFamiliaNumerosa: "general", numeroHijos: 3 } },
        500,
      ],
      [
        { modalidad: { categoriaFamiliaNumerosa: "especial", numeroHijos: 5 } },
        1_150,
      ],
      [
        {
          modalidad: {
            categoriaFamiliaNumerosa: "general",
            numeroHijos: 3,
            discapacidad65: true,
          },
        },
        1_000,
      ],
    ],
  },
  madrid: {
    madrid_familias_dos_descendientes_ingresos_reducidos: [
      [
        familia(4, 9_744),
        70,
        {
          ...q(1_000),
          deduccionesPreviasCuotaAutonomicaCentimos: e(300),
        },
      ],
      [familia(4, 9_744.01), 0, q(1_000)],
      [
        familia(4, 0),
        0,
        {
          ...q(1_000),
          deduccionesPreviasCuotaAutonomicaCentimos: e(1_000),
        },
      ],
    ],
    madrid_gastos_educativos: [
      [
        { ...personas(partidas({ idiomas: 3_000 })), ...familia(2, 46_860) },
        412.4,
      ],
      [
        { ...personas(partidas({ idiomas: 3_000 })), ...familia(2, 46_860.01) },
        0,
      ],
      [
        {
          ...personas(partidas({ escolaridad: 7_000 })),
          ...familia(3, 0),
          ...dos,
        },
        463.95,
      ],
      [
        {
          ...personas(partidas({ primer_ciclo_infantil: 8_000 })),
          ...familia(3, 0),
        },
        1_031,
      ],
      [
        {
          ...personas({
            partidas: [
              {
                clase: "escolaridad",
                baseCentimos: e(1_200),
                ayudasCentimos: e(200),
              },
              { clase: "vestuario", baseCentimos: e(100) },
            ],
          }),
          ...familia(3, 0),
        },
        155,
      ],
    ],
    madrid_incremento_costes_financiacion_vivienda: [
      [
        {
          ...base(800),
          ...familia(1, 0),
          valorBienCentimos: e(390_000),
        },
        200,
        bi(30_930),
      ],
      [
        {
          ...base(800),
          ...familia(1, 0),
          valorBienCentimos: e(390_000),
        },
        0,
        bi(30_930.01),
      ],
      [
        {
          ...base(1_500),
          ...familia(1, 0),
          valorBienCentimos: e(390_000),
        },
        300,
      ],
      [
        {
          ...base(1_500),
          ...familia(1, 0),
          valorBienCentimos: e(390_000.01),
        },
        0,
      ],
    ],
    madrid_inversiones_nuevos_contribuyentes_extranjero: [
      [base(10_000), 2_000],
      [base(5_000), 1_000],
    ],
    madrid_vivienda_municipios_despoblacion: [
      [
        { ...base(120_000), ...familia(1, 0), ejercicioOrigen: 2025 },
        1_200,
        { ...edad(34), ...bi(30_930) },
      ],
      [
        { ...base(120_000), ...familia(1, 0), ejercicioOrigen: 2025 },
        0,
        { ...edad(34), ...bi(30_930.01) },
      ],
      [
        { ...base(200_000), ...familia(1, 0), ejercicioOrigen: 2024 },
        1_546.5,
        edad(35),
      ],
      [
        { ...base(200_000), ...familia(1, 0), ejercicioOrigen: 2025 },
        0,
        edad(35),
      ],
      [
        { ...base(60_000), ...familia(1, 0), ejercicioOrigen: 2025 },
        600,
        edad(30),
      ],
    ],
    madrid_vivienda_nacimiento_adopcion_hijos: [
      [{ ...base(100_000), ...familia(2, 46_860) }, 1_000],
      [{ ...base(100_000), ...familia(2, 46_860.01) }, 0],
      [{ ...base(200_000), ...familia(2, 0) }, 1_546.5],
    ],
    // Págs. 403-404: el año del parto múltiple, 721,70 € más por hijo; 61.860 € entre toda la familia.
    madrid_nacimiento_adopcion_hijos: [
      [familia(3, 31_860), 721.7, bi(30_000)],
      [familia(3, 31_860.01), 0, bi(30_000)],
      [familia(3, 0), 0, bi(30_930.01)],
      [{}, DECLARAR],
      [{ unidades: 2, ...dos, ...familia(4, 0) }, 721.7],
      [
        {
          unidades: 2,
          ejercicioOrigen: 2025,
          ...familia(4, 0, { partoMultiple: true }),
        },
        2_886.8,
      ],
      [
        {
          unidades: 2,
          ejercicioOrigen: 2024,
          ...familia(4, 0, { partoMultiple: true }),
        },
        1_443.4,
      ],
      [{ unidades: 2, ...familia(4, 0, { partoMultiple: true }) }, INVALIDA],
      [
        { unidades: 2, ...dos, titularesConDerecho: 3, ...familia(4, 0) },
        INVALIDA,
      ],
      [familia(3, 0, { colectivoCualificado: true }), INVALIDA],
    ],
    madrid_arrendamiento_vivienda_habitual: [
      [base(5_000), 0, edad(40)],
      [base(5_000), DECLARAR, edad(30)],
      [{ ...base(8_000), ...familia(1, 0) }, 1_237.2, edad(30)],
      [
        { ...base(8_000), ...familia(2, 41_860) },
        1_237.2,
        { ...edad(30), ...bi(20_000) },
      ],
      [
        { ...base(8_000), ...familia(2, 41_860.01) },
        0,
        { ...edad(30), ...bi(20_000) },
      ],
    ],
    madrid_autoempleo_jovenes_menores_35: [
      [{ unidades: 2 }, INVALIDA, edad(30)],
    ],
  },
  murcia: {
    murcia_instalaciones_recursos_energeticos_renovables: [
      ...(
        [
          [34_999.99, 5_000],
          [35_000, 3_750],
          [44_999.99, 3_750],
          [45_000, 2_500],
          [59_999.99, 2_500],
          [60_000, 0],
        ] as const
      ).map(([renta, esperado]): Vector => [base(10_000), esperado, bi(renta)]),
      [base(16_000), 7_000],
      [{ ...base(8_000), gastoTotalCentimos: e(16_000) }, 3_500],
      [{ ...base(10_000), ayudasCentimos: e(4_000) }, 3_000],
    ],
    murcia_mujeres_trabajadoras: [
      [
        personas(
          { clase: "hijo", orden: 1, edad: 10, dias: 365 },
          { clase: "hijo", orden: 2, edad: 8, dias: 365 }
        ),
        650,
        bi(20_000),
      ],
      [
        personas({ clase: "hijo", orden: 1, edad: 10, dias: 365 }),
        0,
        bi(20_000.01),
      ],
      [personas({ clase: "hijo", orden: 1, edad: 10, dias: 100 }), 82.19],
      [personas({ clase: "hijo", orden: 4, edad: 1, dias: 365 }), 400],
      [personas({ clase: "dependiente", dias: 365 }), 400],
      [personas({ clase: "dependiente", dias: 100 }), DECLARAR],
      [personas({ clase: "hijo", orden: 1, edad: 18, dias: 365 }), 0],
    ],
    murcia_nueva_vivienda_o_ampliacion_familias_numerosas: [
      [
        {
          ...base(6_000),
          ejercicioOrigen: 2025,
          modalidad: { categoriaFamiliaNumerosa: "general" },
        },
        500,
      ],
      [
        {
          ...base(6_000),
          ejercicioOrigen: 2025,
          modalidad: { categoriaFamiliaNumerosa: "especial" },
        },
        750,
      ],
      [
        {
          ...base(2_000),
          ejercicioOrigen: 2011,
          modalidad: { categoriaFamiliaNumerosa: "especial" },
        },
        300,
      ],
      [
        {
          ...base(2_000),
          ejercicioOrigen: 2010,
          modalidad: { categoriaFamiliaNumerosa: "especial" },
        },
        INVALIDA,
      ],
    ],
    murcia_recarga_vehiculos_electricos: [
      [base(3_000), 3_000],
      [base(6_000), 4_000],
      [{ ...base(3_000), ayudasCentimos: e(1_000) }, 2_000],
    ],
    murcia_regimen_transitorio_inversion_vivienda_habitual: [
      [{ ...base(8_214), clase: "1998_2000" }, 246.42],
      [{ ...base(8_215), clase: "1998_2000" }, DECLARAR],
      [
        { ...base(1_000), clase: "1998_2000" },
        30,
        { ...bi(24_199.99), baseImponibleAhorroCentimos: e(1_800) },
      ],
      [{ ...base(1_000), clase: "1998_2000" }, 20, bi(24_200)],
      [
        { ...base(1_000), clase: "1998_2000" },
        20,
        { ...bi(20_000), baseImponibleAhorroCentimos: e(1_800.01) },
      ],
      // Por encima de las 41.000 pesetas de la Ley 9/1999.
      [{ ...base(9_000), clase: "1998_2000" }, DECLARAR],
      [{ ...base(2_000), clase: "2001_2012" }, 100, bi(30_000)],
    ],
    murcia_vehiculos_electricos: [
      [{ ...conAyuda(30_000, 7_000), clase: "turismo" }, 6_900],
      [{ ...base(50_000), clase: "turismo" }, 6_750, bi(45_000)],
      [{ ...base(10_000), clase: "turismo" }, 3_000],
      [{ ...base(10_000), clase: "turismo" }, 2_250, bi(35_000)],
      [{ ...base(10_000), clase: "turismo" }, 1_500, bi(45_000)],
      [{ ...base(10_000), clase: "turismo" }, 0, bi(60_000)],
      [{ ...base(50_000), clase: "turismo" }, 7_000],
      [{ ...base(50_000), clase: "turismo", ...dos }, 3_500],
      [{ ...base(12_000), clase: "motocicleta" }, 3_000],
      [{ ...base(5_000), clase: "ciclomotor" }, 900],
      [{ ...base(5_000), clase: "camion" }, INVALIDA],
    ],
    murcia_vivienda_jovenes_hasta_40: [
      [
        base(8_000),
        300,
        { ...bi(38_199.99), baseImponibleAhorroCentimos: e(1_800) },
      ],
      [base(8_000), 0, bi(40_000)],
      [
        base(8_000),
        0,
        { ...bi(20_000), baseImponibleAhorroCentimos: e(1_800.01) },
      ],
      [{ ...base(8_000), baseEstatalViviendaCentimos: e(7_040) }, 100],
      [base(8_000), 0, edad(41)],
    ],
    murcia_gastos_guarderia: [
      [base(1_000), 200, bi(30_000)],
      [base(1_000), 0, bi(30_000.01)],
    ],
    murcia_gastos_veterinarios: [
      [base(200), 60, bi(25_000)],
      [base(200), 0, bi(25_000.01)],
    ],
    murcia_arrendamiento_vivienda_habitual: [[conAyuda(3_000, 1_000), 200]],
  },
  "la-rioja": {
    rioja_adecuacion_vivienda_discapacidad: [
      [base(2_000), 300, { discapacidadContribuyente: discapacidad33a64() }],
      [base(10_000), 1_356, { discapacidadContribuyente: con65 }],
      [base(2_000), 0],
    ],
    rioja_adquisicion_construccion_vivienda_jovenes: [
      [base(4_000), 200, { ...edad(35), ...bl(18_030, 1_800) }],
      [base(4_000), 120, { ...edad(35), ...bl(18_030.01, 1_800) }],
      [base(4_000), 120, { ...edad(35), ...bl(18_030, 1_800.01) }],
      [{ ...base(4_000), baseEstatalViviendaCentimos: e(8_040) }, 50, edad(35)],
      [base(4_000), 0, edad(36)],
    ],
    rioja_donaciones_fomento_mecenazgo: [
      [partidas({ fomento_mecenazgo: 1_000 }), 150, q(4_000)],
      [
        partidas({ fomento_mecenazgo: 2_000, patrimonio_historico: 2_000 }),
        500,
        q(4_000),
      ],
      [
        partidas({ empresas_culturales: 1_000, bienes_autores: 2_000 }),
        600,
        q(4_000),
      ],
      [
        partidas({ empresas_culturales: 3_000, bienes_autores: 3_000 }),
        1_000,
        q(4_000),
      ],
      [
        partidas({ empresas_culturales: 3_000, bienes_autores: 3_000 }),
        600,
        q(2_000),
      ],
      [partidas({ fomento_mecenazgo: 1_000, bienes_autores: 1_000 }), INVALIDA],
    ],
    rioja_ejercicio_fisico_deporte: [
      [base(200), 60],
      [{ ...base(200), ...colectivo }, 200],
    ],
    rioja_hijo_0_3_pequenos_municipios: [
      [personas({ edad: 1, meses: 12 }), 1_200],
      [{ ...personas({ edad: 0, meses: 6 }), ...dos }, 300],
      [personas({ edad: 2, meses: 2 }), 200],
      [personas({ edad: 3, meses: 2 }), DECLARAR],
    ],
    rioja_inversion_vivienda_jovenes_menores_36: [
      [base(10_000), 1_350, { ...edad(35), ...bl(18_030, 1_800) }],
      [base(10_000), 0, { ...edad(35), ...bl(18_030.01, 1_800) }],
      [base(10_000), 0, { ...edad(35), ...bl(18_030, 1_800.01) }],
      [base(2_000), 300, edad(35)],
      [base(2_000), 0, edad(36)],
    ],
    rioja_obras_rehabilitacion_vivienda_habitual: [
      [base(10_000), 632.8, { ...edad(35), ...bl(18_030, 1_800) }],
      [base(10_000), 452, { ...edad(35), ...bl(18_030.01, 1_800) }],
      [base(10_000), 180.8, edad(36)],
    ],
    rioja_paliar_subida_intereses_hipotecarios: [
      [base(1_000), 150],
      [base(6_000), 750],
      [{ ...base(6_000), ...dos }, 375],
    ],
    rioja_segunda_vivienda_medio_rural: [
      [base(4_000), 320],
      [base(8_000), 450.76],
      [{ ...base(4_000), baseEstatalViviendaCentimos: e(8_040) }, 80],
    ],
    rioja_arrendamiento_menores_36: [[conAyuda(3_000, 1_000), 200, edad(35)]],
  },
  "comunitat-valenciana": {
    valenciana_conciliacion_trabajo_familia: [
      [{ ...base(600), ...personas({ meses: 12 }) }, 460, bl(27_000)],
      [{ ...base(600), ...personas({ meses: 12 }) }, 460, bl(27_000.01)],
      [{ ...base(600), ...personas({ meses: 6 }) }, 115, bl(28_500)],
      [{ ...base(600), ...personas({ meses: 12 }) }, 0, bl(30_000)],
      [
        { ...base(600), ...personas({ meses: 12 }, { meses: 12 }) },
        600,
        bl(27_000),
      ],
      [{ ...base(5_000), ...personas({ meses: 12 }), ...dos }, 230],
    ],
    valenciana_donaciones_cesiones_fines_culturales_cientificos_deportivos: [
      [{ ...base(450), clase: "sin_deduccion_estatal" }, 112.5, bl(10_000)],
      [{ ...base(450), clase: "con_deduccion_estatal" }, 100, bl(10_000)],
      [
        { ...base(450), clase: "con_deduccion_estatal" },
        105,
        { ...bl(10_000), fechaDevengo: "2025-05-31" },
      ],
      [
        { ...base(450), clase: "con_deduccion_estatal" },
        100,
        { ...bl(10_000), fechaDevengo: "2025-06-01" },
      ],
      [{ ...base(450), clase: "sin_deduccion_estatal" }, 75, bl(1_000)],
    ],
    valenciana_dos_o_mas_descendientes: [
      [
        familia(4, 15_000),
        150,
        {
          ...q(2_000),
          deduccionesPreviasCuotaAutonomicaCentimos: e(500),
        },
      ],
      [familia(4, 15_000.01), 0, q(2_000)],
      [familia(4, 14_000), 200, q(2_000)],
    ],
    valenciana_arrendamiento_cesion_uso_vivienda: [
      [{ ...base(1_000), diasContrato: 365 }, 200],
      [{ ...base(1_000), diasContrato: 365 }, 250, edad(30)],
      // Con 36 años el porcentaje cambia el día del cumpleaños, salvo que ya dé igual (pág. 565).
      [{ ...base(1_000), diasContrato: 365 }, DECLARAR, edad(36)],
      [{ ...base(1_000), diasContrato: 365 }, 200, edad(37)],
      [
        {
          ...base(1_000),
          diasContrato: 365,
          modalidad: { discapacidad65: true, colectivoCualificado: true },
        },
        300,
        edad(36),
      ],
      [
        { ...base(1_000), diasContrato: 365 },
        300,
        { ...edad(30), discapacidadContribuyente: con65 },
      ],
      ...(
        [
          [27_000, 800],
          [27_000.01, 800],
          [28_500, 400],
          [30_000, 0],
          [30_000.01, 0],
        ] as const
      ).map(
        ([renta, esperado]): Vector => [
          { ...base(5_000), diasContrato: 365 },
          esperado,
          bl(renta),
        ]
      ),
      [{ ...base(5_000), diasContrato: 365 }, 950, edad(30)],
      [
        { ...base(5_000), diasContrato: 365 },
        1_100,
        { ...edad(30), discapacidadContribuyente: con65 },
      ],
      [
        { ...base(5_000), ...dos, diasContrato: 73 },
        110,
        { ...edad(30), discapacidadContribuyente: con65 },
      ],
    ],
    valenciana_autoconsumo_renovables: [
      [{ ...conAyuda(5_000, 3_000), clase: "vivienda_habitual" }, 800],
      [{ ...base(10_000), clase: "vivienda_habitual" }, 3_520],
      [{ ...base(5_000), clase: "segunda_residencia" }, 1_000],
      [
        {
          ...base(3_000),
          clase: "vivienda_habitual",
          gastoTotalCentimos: e(12_000),
        },
        880,
      ],
    ],
    valenciana_ayudas_publicas_erte_covid: [
      [base(500), 35, tipos],
      [base(0), 0, tipos],
      [
        base(1_000),
        82.5,
        { ...tipos, cuotaGeneralAutonomicaCentimos: e(1_650) },
      ],
    ],
    valenciana_vivienda_ayudas_publicas: [
      [{ clase: "importe_fijo" }, 112],
      [{ clase: "importe_fijo", unidades: 4 }, 28],
      [
        { ...base(3_000), clase: "tipo_medio" },
        240,
        { ...tipos, cuotaGeneralAutonomicaCentimos: e(1_600) },
      ],
    ],
    valenciana_conservacion_patrimonio_cultural_titulares: [
      [base(250), 50, bl(10_000)],
      [base(450), 100, bl(10_000)],
      [base(450), 105, { ...bl(10_000), fechaDevengo: "2025-05-31" }],
      [base(450), 62.5, bl(1_000)],
    ],
    valenciana_dana_aportaciones_fondos_propios_entidades: [
      [base(30_000), 9_900, bl(100_000)],
      [base(10_000), 2_700, bl(20_000)],
      [base(2_000), 900, bl(20_000)],
    ],
    valenciana_dana_danos_materiales_vivienda_habitual: [
      ...(
        [
          [40_000, 2_000],
          [40_000.01, 2_000],
          [42_500, 1_000],
          [45_000, 0],
          [45_000.01, 0],
        ] as const
      ).map(([renta, esperado]): Vector => [base(3_000), esperado, bl(renta)]),
      [{ ...base(3_000), ...dos }, 1_000],
      [{ ...base(900), ayudasCentimos: e(200) }, 700],
    ],
    valenciana_deporte_actividades_saludables: [
      [base(600), 150, bl(54_000)],
      [base(600), 75, bl(57_000)],
      [base(600), 0, bl(60_000)],
      [base(100), 50, edad(65)],
      [base(100), 100, edad(75)],
      [{ ...base(400), ...dos }, 60],
      [{ ...base(1_000), ...dos }, DECLARAR],
    ],
    valenciana_empleados_hogar_cuidado_personas: [
      [{ ...base(1_000), ...personas({ clase: "menor_5" }) }, 500],
      [
        {
          ...base(3_000),
          ...personas({ clase: "ascendiente" }, { clase: "ascendiente" }),
        },
        550,
      ],
      [{ ...base(3_000), ...personas({ clase: "menor_5" }) }, 660, bl(27_000)],
      [{ ...base(3_000), ...personas({ clase: "menor_5" }) }, 330, bl(28_500)],
      [{ ...base(3_000), ...personas({ clase: "menor_5" }) }, 0, bl(30_000)],
      [
        {
          ...base(3_000),
          ...personas({ clase: "menor_5" }, { clase: "ascendiente" }),
        },
        990,
      ],
      [
        {
          ...base(5_000),
          ...personas({ clase: "menor_5" }),
          ...colectivo,
        },
        1_100,
      ],
      [{ ...base(1_000), ...personas({ clase: "menor_5" }), ...dos }, 330],
    ],
    valenciana_gastos_salud: [
      [partidas({ enfermedades_cronicas_raras: 40 }), 40],
      [partidas({ dano_cerebral_alzheimer: 40 }), 40],
      [partidas({ salud_bucodental: 100 }), 30],
      [partidas({ salud_mental: 100 }), 30],
      [partidas({ optica: 100 }), 30],
      ...(
        [
          [54_000, 600],
          [57_000, 300],
          [60_000, 0],
        ] as const
      ).map(
        ([renta, esperado]): Vector => [
          partidas({
            enfermedades_cronicas_raras: 1_000,
            dano_cerebral_alzheimer: 1_000,
            salud_bucodental: 1_000,
            salud_mental: 1_000,
            optica: 1_000,
          }),
          esperado,
          bl(renta),
        ]
      ),
      [
        {
          ...partidas({
            enfermedades_cronicas_raras: 1_000,
            dano_cerebral_alzheimer: 1_000,
            salud_bucodental: 1_000,
            salud_mental: 1_000,
            optica: 1_000,
          }),
          modalidad: { categoriaFamiliaNumerosa: "general" },
        },
        700,
      ],
      [{ ...partidas({ salud_bucodental: 400 }), ...dos }, 60],
      [{ ...partidas({ salud_bucodental: 1_000 }), ...dos }, DECLARAR],
    ],
    valenciana_incremento_costes_financiacion_vivienda: [
      [
        {
          ...base(1_100),
          ejercicioOrigen: 2023,
          cifraAnteriorCentimos: e(1_000),
        },
        50,
      ],
      ...(
        [
          [27_000, 100],
          [27_000.01, 100],
          [28_500, 50],
          [30_000, 0],
        ] as const
      ).map(
        ([renta, esperado]): Vector => [
          {
            ...base(1_300),
            ejercicioOrigen: 2020,
            cifraAnteriorCentimos: e(1_000),
          },
          esperado,
          bl(renta),
        ]
      ),
      [
        {
          ...base(900),
          ejercicioOrigen: 2020,
          cifraAnteriorCentimos: e(1_000),
        },
        0,
      ],
      [
        {
          ...base(1_200),
          ejercicioOrigen: 2024,
          cifraAnteriorCentimos: e(500),
        },
        DECLARAR,
      ],
    ],
    valenciana_inversion_entidades_nuevas_reciente_creacion: [
      [base(10_000), 3_000],
      [{ ...base(10_000), ...colectivo }, 4_500],
      [partidas({ ordinaria: 40_000, cualificada: 40_000 }), 21_600],
      [
        { ...base(40_000), ...colectivo },
        9_900,
        { fechaDevengo: "2025-12-29" },
      ],
    ],
    valenciana_material_escolar: [
      [personas({ dias: 365 }), 110, bl(27_000)],
      [personas({ dias: 365 }), 55, bl(28_500)],
      [personas({ dias: 365 }), 0, bl(30_000)],
      [{ ...personas({ dias: 73 }), ...dos }, 11],
    ],
    valenciana_municipio_riesgo_despoblamiento: [
      [{}, 330],
      [personas({}, {}, {}), 594],
      [personas({}, {}, {}, {}), 594],
      [{ ...personas({}), ...dos }, 396],
      [personas({}, { titularesConDerecho: 2 }), 495],
    ],
    valenciana_obras_conservacion_mejora_2014_2015: [
      [
        {
          ...conAyuda(4_000, 1_000),
          clase: "obras_2015",
          saldoBaseCentimos: e(5_000),
        },
        750,
      ],
      ...(
        [
          [23_000, 1_125],
          [23_000.01, 1_124.99],
          [24_000, 562.5],
          [25_000, 0],
          [25_000.01, 0],
        ] as const
      ).map(
        ([renta, esperado]): Vector => [
          {
            ...base(6_000),
            clase: "obras_2015",
            saldoBaseCentimos: e(5_000),
          },
          esperado,
          bl(renta),
        ]
      ),
      [
        {
          ...base(6_000),
          clase: "obras_2015",
          saldoBaseCentimos: e(3_500),
          ...dos,
          ...cuota([7, 10]),
        },
        787.5,
      ],
      [
        {
          ...base(6_000),
          clase: "obras_2014",
          saldoBaseCentimos: e(1_000),
        },
        100,
      ],
    ],
    valenciana_obras_conservacion_mejora_periodo: [
      [conAyuda(5_000, 3_000), 400],
      [base(6_000), 1_100, bl(27_000)],
      [base(6_000), 550, bl(28_500)],
      [base(6_000), 0, bl(30_000)],
      // Con otro declarante con derecho, la base máxima va por titularidad (pág. 596): 20 % × 5.500 × 7/10.
      [{ ...base(6_000), ...dos, ...cuota([7, 10]) }, 770],
      [{ ...base(6_000), ...dos, ...cuota([1, 2]) }, 550],
      [{ ...base(6_000), ...dos }, INVALIDA],
      [{ ...base(6_000), ...colectivo }, 2_750],
      // Un importe pequeño: el coeficiente sobre el importe o sobre el límite no da lo mismo.
      [base(1_000), DECLARAR, bl(28_500)],
    ],
    valenciana_vehiculos_orden_5_2020: [
      [{ ...base(1_600), clase: "bicicleta_urbana" }, 55],
      [{ ...base(1_600), clase: "kit_electrificacion" }, 66],
      [{ ...base(1_600), clase: "movilidad_personal" }, 49.5],
      [{ ...base(1_600), clase: "bicicleta_electrica" }, 154, bl(27_000)],
      [{ ...base(1_600), clase: "bicicleta_electrica" }, 77, bl(28_500)],
      [{ ...base(1_600), clase: "bicicleta_electrica" }, 0, bl(30_000)],
      [{ ...base(800), clase: "bicicleta_electrica", ...dos }, 77],
      // El coeficiente reduce el «importe o límite» (pág. 604): 50 € o 77 €.
      [{ ...base(1_000), clase: "bicicleta_electrica" }, DECLARAR, bl(28_500)],
      [{ ...base(400), clase: "movilidad_personal" }, 40],
      // El Manual da 750 € y 770 € para la bicicleta familiar.
      [{ ...base(760), clase: "bicicleta_familiar" }, DECLARAR],
      [{ ...base(700), clase: "bicicleta_familiar" }, 70],
      [
        {
          ...base(1_600),
          clase: "bicicleta_electrica",
          ayudasCentimos: e(200),
        },
        DECLARAR,
      ],
    ],
    valenciana_fomento_formacion_musical: [[conAyuda(200, 100), 100]],
  },
}

describe("vectores del Manual Renta 2025 por comunidad", () => {
  for (const [residencia, fichas] of Object.entries(VECTORES))
    for (const [codigo, vectores] of Object.entries(fichas))
      it.each(vectores.map((v, i) => [i + 1, v] as const))(
        `${codigo} %i`,
        (_, [solicitud, esperado, hechos]) => {
          expect(
            derecho(
              residencia as Residencia,
              [{ codigo, ...solicitud }],
              hechos
            )
          ).toBe(esperado)
        }
      )
})

describe("deducciones de 2025 que dependen de las demás de la declaración", () => {
  it("la de familias con ingresos reducidos se calcula sobre la cuota que dejan las otras, salvo la de nuevos residentes", () => {
    const reducidos = {
      codigo: "madrid_familias_dos_descendientes_ingresos_reducidos",
      ...familia(4, 0),
    }
    const con = (codigo: string, euros: number) =>
      derecho(
        "madrid",
        [reducidos, { codigo, baseCentimos: e(euros) }],
        q(1_000)
      )
    // 10 % de (1.000 − 300 de intereses de estudios).
    expect(con("madrid_intereses_estudios_grado_master_doctorado", 300)).toBe(
      70
    )
    // La inversión de nuevos residentes se aplica después: 10 % de 1.000.
    expect(
      con("madrid_inversiones_nuevos_contribuyentes_extranjero", 2_500)
    ).toBe(100)
  })

  it("comparten base máxima y se declaran solo cuando la suma la supera", () => {
    const rehabilitacion = "rioja_obras_rehabilitacion_vivienda_habitual"
    const adecuacion = "rioja_adecuacion_vivienda_discapacidad"
    const con = (obras: number, adaptacion: number) =>
      derecho(
        "la-rioja",
        [
          { codigo: rehabilitacion, baseCentimos: e(obras) },
          { codigo: adecuacion, baseCentimos: e(adaptacion) },
        ],
        { ...edad(35), discapacidadContribuyente: con65 }
      )
    expect(con(1_000, 8_040)).toBe(70)
    expect(con(1_000.01, 8_040)).toBe(DECLARAR)
  })

  it.each([
    [
      "extremadura",
      "extremadura_vivienda_zonas_rurales",
      "extremadura_vivienda_jovenes_victimas_terrorismo",
    ],
    [
      "la-rioja",
      "rioja_inversion_vivienda_jovenes_menores_36",
      "rioja_adquisicion_construccion_vivienda_jovenes",
    ],
    [
      "la-rioja",
      "rioja_inversion_vivienda_jovenes_menores_36",
      "rioja_obras_rehabilitacion_vivienda_habitual",
    ],
    [
      "comunitat-valenciana",
      "valenciana_empleados_hogar_cuidado_personas",
      "valenciana_ascendientes_mayores_discapacidad",
    ],
    [
      "illes-balears",
      "balears_conciliacion_menores_6",
      "balears_gastos_mayores_65_discapacidad",
    ],
    [
      "comunitat-valenciana",
      "valenciana_arrendamiento_cesion_uso_vivienda",
      "valenciana_primera_vivienda_menores_35",
    ],
    [
      "comunitat-valenciana",
      "valenciana_arrendamiento_cesion_uso_vivienda",
      "valenciana_vivienda_discapacidad",
    ],
    [
      "comunitat-valenciana",
      "valenciana_arrendamiento_cesion_uso_vivienda",
      "valenciana_vivienda_ayudas_publicas",
    ],
    [
      "murcia",
      "murcia_arrendamiento_vivienda_habitual",
      "murcia_vivienda_jovenes_hasta_40",
    ],
    [
      "murcia",
      "murcia_arrendamiento_vivienda_habitual",
      "murcia_nueva_vivienda_o_ampliacion_familias_numerosas",
    ],
    [
      "murcia",
      "murcia_arrendamiento_vivienda_habitual",
      "murcia_regimen_transitorio_inversion_vivienda_habitual",
    ],
  ] as const)("%s: %s y %s son incompatibles", (residencia, a, b) => {
    expect(derecho(residencia, [{ codigo: a }, { codigo: b }])).toBe(
      "IncompatibilidadMutua"
    )
  })

  it.each([
    [
      "aragon",
      "aragon_inversion_acciones_mab",
      "aragon_inversion_economia_social",
    ],
    [
      "illes-balears",
      "balears_mecenazgo_cultural_cientifico_tecnologico",
      "balears_fomento_lengua_catalana",
    ],
    [
      "canarias",
      "canarias_donaciones_entidades_sin_animo_lucro",
      "canarias_donaciones_finalidad_ecologica",
    ],
    [
      "cantabria",
      "cantabria_cuidado_familiares",
      "cantabria_nacimiento_adopcion_hijos",
    ],
    [
      "cantabria",
      "cantabria_inversiones_donaciones_economia_social",
      "cantabria_inversion_entidades_nuevas_reciente_creacion",
    ],
    [
      "cantabria",
      "cantabria_inversiones_nuevos_contribuyentes_extranjero",
      "cantabria_inversion_entidades_nuevas_reciente_creacion",
    ],
    [
      "castilla-la-mancha",
      "clm_inversion_acciones_participaciones_mercantiles",
      "clm_inversion_economia_social",
    ],
    [
      "galicia",
      "galicia_inversion_mab",
      "galicia_inversion_proyectos_especial_interes",
    ],
    [
      "galicia",
      "galicia_climatizacion_agua_caliente_renovables",
      "galicia_aldeas_modelo",
    ],
    [
      "madrid",
      "madrid_vivienda_municipios_despoblacion",
      "madrid_vivienda_nacimiento_adopcion_hijos",
    ],
    [
      "madrid",
      "madrid_inversiones_mercado_alternativo_bursatil",
      "madrid_inversiones_nuevos_contribuyentes_extranjero",
    ],
    [
      "murcia",
      "murcia_vivienda_jovenes_hasta_40",
      "murcia_nueva_vivienda_o_ampliacion_familias_numerosas",
    ],
    ["murcia", "murcia_inversion_mab", "murcia_inversion_economia_social"],
    [
      "comunitat-valenciana",
      "valenciana_inversion_entidades_nuevas_reciente_creacion",
      "valenciana_dana_aportaciones_fondos_propios_entidades",
    ],
    [
      "comunitat-valenciana",
      "valenciana_vivienda_ayudas_publicas",
      "valenciana_primera_vivienda_menores_35",
    ],
    [
      "comunitat-valenciana",
      "valenciana_autoconsumo_renovables",
      "valenciana_obras_conservacion_mejora_periodo",
    ],
    [
      "comunitat-valenciana",
      "valenciana_autoconsumo_renovables",
      "valenciana_obras_conservacion_mejora_2014_2015",
    ],
    [
      "cantabria",
      "cantabria_arrendamiento_jovenes_mayores_discapacidad",
      "cantabria_arrendamiento_municipios_riesgo_despoblamiento",
    ],
  ] as const)(
    "%s: %s y %s solo son incompatibles por el mismo hecho, y se declaran",
    (residencia, a, b) => {
      expect(derecho(residencia, [{ codigo: a }, { codigo: b }])).toBe(DECLARAR)
      const declarada = (codigo: string) => ({
        codigo,
        importeAcreditadoCentimos: e(100),
        requisitosAcreditados: true,
      })
      expect(derecho(residencia, [declarada(a), declarada(b)])).toBe(100)
    }
  )

  it.each([
    ["asturias", "asturias_acogimiento_no_remunerado_mayores_65", {}],
    ["illes-balears", "balears_nacimiento", personas({ orden: 1 })],
    ["illes-balears", "balears_adopcion", personas({ orden: 1 })],
    [
      "castilla-y-leon",
      "cyl_nacimiento_adopcion_hijos",
      personas({ orden: 1 }),
    ],
    [
      "castilla-y-leon",
      "cyl_partos_adopciones_multiples",
      personas({ orden: 1 }, { orden: 2 }),
    ],
    ["castilla-y-leon", "cyl_gastos_adopcion", {}],
    [
      "castilla-y-leon",
      "cyl_cuotas_seguridad_social_empleados_hogar",
      base(1_000),
    ],
  ] as const)(
    "%s: la ayuda autonómica por el mismo hecho quita el derecho a %s",
    (residencia, codigo, solicitud) => {
      const con = (ayudas: number) =>
        derecho(
          residencia,
          [{ codigo, ...solicitud, ayudasCentimos: e(ayudas) }],
          {
            ...bi(10_000),
            minimoPersonalFamiliarAutonomicoCentimos: e(5_550),
            minimoPersonalFamiliarEstatalCentimos: e(5_550),
          }
        )
      expect(con(0)).toBeGreaterThan(0)
      expect(con(1_000)).toBe(0)
    }
  )

  it("dos condiciones que dan el mismo derecho no se estorban, y una que la ficha no mira se rechaza", () => {
    const alquiler = (modalidad: NonNullable<Solicitud["modalidad"]>) =>
      derecho("andalucia", [
        {
          codigo: "andalucia_alquiler_vivienda_habitual",
          ...base(10_000),
          modalidad,
        },
      ])
    expect(alquiler({ discapacidad65: true, colectivoCualificado: true })).toBe(
      1_500
    )
    expect(alquiler({ partoMultiple: false })).toBe(1_200)
    expect(alquiler({ partoMultiple: true })).toBe(INVALIDA)
    expect(
      alquiler({
        unidadFamiliar: { miembros: 2, basesImponiblesRestoCentimos: 0 },
      })
    ).toBe(INVALIDA)
  })

  it.each([
    ["illes-balears", "balears_arrendamiento_vivienda_habitual"],
    ["extremadura", "extremadura_arrendamiento_vivienda_habitual"],
    ["murcia", "murcia_arrendamiento_vivienda_habitual"],
    ["la-rioja", "rioja_arrendamiento_menores_36"],
    ["comunitat-valenciana", "valenciana_arrendamiento_cesion_uso_vivienda"],
    ["la-rioja", "rioja_paliar_subida_intereses_hipotecarios"],
    [
      "comunitat-valenciana",
      "valenciana_incremento_costes_financiacion_vivienda",
    ],
  ] as const)(
    "%s: el derecho a la deducción estatal por vivienda excluye %s",
    (residencia, codigo) => {
      const con = (...deduccionesEstatales: ReadonlyArray<string>) =>
        derecho(residencia, [{ codigo, ...base(3_000) }], {
          deduccionesEstatales,
        })
      expect(con("vivienda-habitual")).toBe("IncompatibilidadMutua")
      expect(con("donativos")).not.toBe("IncompatibilidadMutua")
    }
  )

  it("Cantabria: las obras de mejora piden el importe si las mismas cantidades pueden dar derecho a una deducción estatal", () => {
    const obras = (solicitud: Solicitud, ...estatales: ReadonlyArray<string>) =>
      derecho(
        "cantabria",
        [{ codigo: "cantabria_obras_mejora", ...solicitud }],
        { deduccionesEstatales: estatales }
      )
    expect(obras(base(1_000), "donativos")).toBe(150)
    for (const estatal of ["vivienda-habitual", "eficiencia-energetica"]) {
      expect(obras(base(1_000), estatal)).toBe(DECLARAR)
      expect(
        obras(
          { importeAcreditadoCentimos: e(90), requisitosAcreditados: true },
          estatal
        )
      ).toBe(90)
      // Lo pendiente de 2023 y 2024 no son cantidades de este ejercicio.
      expect(
        obras({ baseCentimos: 0, saldoAnteriorCentimos: e(80) }, estatal)
      ).toBe(80)
    }
  })

  it.each([
    ["murcia", "murcia_vivienda_jovenes_hasta_40", 300, 226],
    ["la-rioja", "rioja_adquisicion_construccion_vivienda_jovenes", 452, 226],
    ["la-rioja", "rioja_segunda_vivienda_medio_rural", 450.76, 361.6],
  ] as const)(
    "%s: con derecho a la deducción estatal, %s exige la base que ocupa",
    (residencia, codigo, entera, conMitad) => {
      const con = (
        baseEstatal: number | undefined,
        ...deduccionesEstatales: ReadonlyArray<string>
      ) =>
        derecho(
          residencia,
          [
            {
              codigo,
              ...base(9_040),
              ...(baseEstatal === undefined
                ? {}
                : { baseEstatalViviendaCentimos: e(baseEstatal) }),
            },
          ],
          { edadContribuyente: 30, deduccionesEstatales }
        )
      expect(con(undefined)).toBe(entera)
      expect(con(undefined, "vivienda-habitual")).toBe(INVALIDA)
      expect(con(0, "vivienda-habitual")).toBe(entera)
      expect(con(4_520, "vivienda-habitual")).toBe(conMitad)
    }
  )

  it.each([
    [
      "asturias",
      "asturias_cuidado_descendientes_hasta_25",
      [{ edad: 7 }, { edad: 8 }],
      [600, 900],
    ],
    [
      "comunitat-valenciana",
      "valenciana_nacimiento_adopcion_guarda_acogimiento",
      [{ orden: 1 }, { orden: 2 }],
      [675, 975],
    ],
    [
      "aragon",
      "aragon_libros_texto_material_escolar",
      [{ gastoCentimos: e(20) }, { gastoCentimos: e(20) }],
      [20, 30],
    ],
  ] as const)(
    "%s: %s reparte cada importe entre quienes comparten el derecho por esa persona",
    (residencia, codigo, [uno, otro], [ambosDeDos, unoSolo]) => {
      const con = (...lista: ReadonlyArray<PersonaSolicitud2025>) =>
        derecho(
          residencia,
          [{ codigo, titularesConDerecho: 2, personas: lista }],
          bi(9_000)
        )
      expect(con(uno, otro)).toBe(ambosDeDos)
      expect(con({ ...uno, titularesConDerecho: 1 }, otro)).toBe(unoSolo)
      expect(
        con(
          { ...uno, titularesConDerecho: 1 },
          { ...otro, titularesConDerecho: 2 }
        )
      ).toBe(unoSolo)
    }
  )

  it("se rechaza el reparto propio de una persona en una ficha que solo reparte el total", () => {
    const cuidadores = (titularesConDerecho: number) =>
      derecho("comunitat-valenciana", [
        {
          codigo: "valenciana_empleados_hogar_cuidado_personas",
          ...base(1_000),
          titularesConDerecho: 2,
          personas: [{ clase: "menor_5", titularesConDerecho }],
        },
      ])
    expect(cuidadores(2)).toBe(330)
    expect(cuidadores(1)).toBe(INVALIDA)
  })

  it("Balears: la mitad de cada progenitor se mira hijo a hijo", () => {
    const nacimiento = (
      personasConDerecho: ReadonlyArray<PersonaSolicitud2025>,
      hechos: Hechos = {}
    ) =>
      derecho(
        "illes-balears",
        [{ codigo: "balears_nacimiento", personas: personasConDerecho }],
        { ...bi(10_000), ...hechos }
      )
    const solo = nacimiento([{ orden: 1 }])
    expect(solo).toBeGreaterThan(0)
    expect(nacimiento([{ orden: 1, titularesConDerecho: 2 }])).toBe(
      Number(solo) / 2
    )
    expect(nacimiento([{ orden: 1, titularesConDerecho: 3 }])).toBe(INVALIDA)
    expect(
      nacimiento([{ orden: 1, titularesConDerecho: 2 }], {
        fechaDevengo: "2025-07-24",
      })
    ).toBe(DECLARAR)
  })

  it("Madrid: suma a la unidad familiar las bases negativas y comprueba el año del nacimiento si se dice", () => {
    const nacimiento = (
      basesImponiblesRestoCentimos: number,
      solicitud: Solicitud = {}
    ) =>
      derecho(
        "madrid",
        [
          {
            codigo: "madrid_nacimiento_adopcion_hijos",
            modalidad: {
              unidadFamiliar: { miembros: 3, basesImponiblesRestoCentimos },
            },
            ...solicitud,
          },
        ],
        bi(30_000)
      )
    expect(nacimiento(e(31_860))).toBe(721.7)
    expect(nacimiento(e(31_860.01))).toBe(0)
    expect(nacimiento(e(-1_000))).toBe(721.7)
    for (const ejercicioOrigen of [2023, 2024, 2025])
      expect(nacimiento(0, { ejercicioOrigen })).toBe(721.7)
    for (const ejercicioOrigen of [2022, 2026])
      expect(nacimiento(0, { ejercicioOrigen })).toBe(INVALIDA)
  })

  it("Canarias: comprueba la clase de cada estudiante, también la de quien no da derecho", () => {
    const mayor = (clase: string) =>
      derecho(
        "canarias",
        [
          {
            codigo: "canarias_estudios_educacion_superior",
            ...personas({ edad: 18, clase: "otra_isla" }, { edad: 25, clase }),
          },
        ],
        bi(10_000)
      )
    expect(mayor("misma_isla")).toBe(1_920)
    expect(mayor("xyz")).toBe(INVALIDA)
  })

  it("Canarias: solo la letra f de las donaciones culturales choca con la inversión en entidades nuevas", () => {
    const con = (clase: string) =>
      derecho("canarias", [
        {
          codigo:
            "canarias_donaciones_fines_culturales_deportivos_investigacion_docencia",
          ...partidas({ [clase]: 1_000 }),
        },
        {
          codigo: "canarias_inversion_entidades_nuevas_reciente_creacion",
          ...base(1_000),
        },
      ])
    expect(con("a")).toBe(150)
    expect(con("f")).toBe(DECLARAR)
  })
})

describe("la entrada se decodifica antes de calcular", () => {
  const autoempleo = { codigo: "madrid_autoempleo_jovenes_menores_35" }
  const numerosa = "andalucia_familia_numerosa"
  /** Lo que llega de un JSON no trae garantizados los tipos. */
  const crudo = (
    residencia: Residencia,
    solicitudes: unknown,
    hechos: Readonly<Record<string, unknown>> = {}
  ) =>
    derecho(
      residencia,
      solicitudes as ReadonlyArray<SolicitudDeduccionAutonomica2025>,
      hechos as Hechos
    )

  it.each([
    ["una solicitud nula", [null]],
    ["una lista nula", null],
    ["una lista que falta", undefined],
    ["un texto vacío", ""],
    ["un objeto de longitud cero", { length: 0 }],
    ["una lista que no lo es", { codigo: numerosa }],
    [
      "una categoría que no existe",
      [{ codigo: numerosa, modalidad: { categoriaFamiliaNumerosa: "xyz" } }],
    ],
    [
      "una unidad familiar nula",
      [{ codigo: numerosa, modalidad: { unidadFamiliar: null } }],
    ],
    [
      "un campo desconocido",
      [{ codigo: numerosa, ...NUMEROSA_GENERAL, ayudaCentimos: 1 }],
    ],
    [
      "una base con decimales",
      [
        {
          codigo: "andalucia_asistencia_personas_discapacidad",
          baseCentimos: 0.5,
        },
        { codigo: "andalucia_ayuda_domestica" },
      ],
    ],
    [
      "una base que no es un número",
      [
        {
          codigo: "andalucia_asistencia_personas_discapacidad",
          baseCentimos: Number.NaN,
        },
      ],
    ],
    [
      "una base negativa",
      [{ codigo: "andalucia_ayuda_domestica", baseCentimos: -1 }],
    ],
    [
      "unidades fuera del entero seguro",
      [{ codigo: "andalucia_adopcion_internacional", unidades: 2 ** 53 }],
    ],
    [
      "titulares fuera del entero seguro",
      [
        {
          codigo: "andalucia_adopcion_internacional",
          titularesConDerecho: 2 ** 53,
        },
      ],
    ],
  ])("rechaza %s", (_, solicitudes) => {
    expect(crudo("andalucia", solicitudes)).toBe(INVALIDA)
  })

  it.each([
    ["edadContribuyente", -1],
    ["edadContribuyente", 0.5],
    ["edadContribuyente", Number.NaN],
    ["cuotaIntegraAutonomicaCentimos", -1],
    ["deduccionesPreviasCuotaAutonomicaCentimos", -1],
    ["minimoPersonalFamiliarAutonomicoCentimos", 0.5],
    ["fechaDevengo", "2025-02-30"],
  ])("rechaza '%s' = %s", (campo, valor) => {
    expect(crudo("madrid", [autoempleo], { [campo]: valor })).toBe(INVALIDA)
  })

  it("pide la edad que decide el derecho o el porcentaje", () => {
    const sinEdad = {
      ejercicio: 2025 as const,
      baseImponibleGeneralCentimos: e(15_000),
      baseImponibleAhorroCentimos: 0,
      cuotaIntegraAutonomicaCentimos: e(1_000),
    }
    for (const [residencia, codigo] of [
      ["madrid", "madrid_arrendamiento_vivienda_habitual"],
      ["asturias", "asturias_arrendamiento_vivienda_habitual"],
    ] as const) {
      const r = evaluarDeduccionesAutonomicas2025({
        ...sinEdad,
        residencia,
        solicitudes: [{ codigo, ...base(5_000) }],
      })
      expect(r._tag === "Rechazadas" && r.motivo).toBe(INVALIDA)
    }
  })

  it("los meses con derecho no pasan del mes del devengo", () => {
    const hijo = (meses: number) =>
      derecho(
        "la-rioja",
        [
          {
            codigo: "rioja_hijo_0_3_pequenos_municipios",
            ...personas({ edad: 1, meses }),
          },
        ],
        { fechaDevengo: "2025-01-31" }
      )
    expect(hijo(1)).toBe(100)
    expect(hijo(2)).toBe(INVALIDA)
  })
})
