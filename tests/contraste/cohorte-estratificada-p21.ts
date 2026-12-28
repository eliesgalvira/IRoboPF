/**
 * Cohorte estratificada de 68 perfiles sintéticos comunes de contribuyentes
 * españoles (P21), separada de forma explícita de las 85 capturas verificadas
 * de Renta WEB Open (`tests/contraste/suites/renta-web-open`).
 *
 * Estratificación:
 * - 17 territorios de régimen común (15 CCAA + Ceuta + Melilla) en 2024 y 2025.
 * - 10 tramos salariales AEAT (14.500 € a 140.000 €) en Madrid y Cataluña 2025.
 * - 14 perfiles compuestos comunes: descendientes (1, 2 y 3 hijos, <3 años),
 *   ascendiente >75, discapacidad 33 % y 65 %, alquiler autonómico 2025,
 *   hipoteca DT 18.ª, donativos Ley 49/2002, plan de pensiones art. 51/52,
 *   capital mobiliario, transmisión de valores y anualidades por alimentos.
 *
 * Estado de contraste Open: `pendiente_captura_open_en_vivo` (nunca se simulan
 * ni fabrican capturas de Renta WEB Open). Cada perfil expone su huella
 * SHA-256 determinista para cotejo futuro contra capturas reales.
 */
// @effect-diagnostics effect/nodeBuiltinImport:off
import { createHash } from "node:crypto"

import type { Residencia } from "../../lib/catalogo/esquema"
import {
  discapacidad33a64,
  discapacidad65OMas,
  sinDiscapacidad,
} from "../../lib/dominio/irpf/caso-fiscal-anual"
import type { HechosCorte1 } from "../../lib/dominio/irpf/liquidar-corte1"
import {
  sinMovilidad,
  todoElTrabajo,
} from "../../lib/dominio/irpf/trabajo/rendimiento-trabajo"
import { DEVENGO_ORDINARIO } from "../../lib/dominio/irpf/trabajo/traza-normativa"
import type { AnioFiscal } from "../../lib/dominio/normativa/anio-fiscal"

export type EstratoPerfilP21 =
  | "territorial_2025"
  | "territorial_2024"
  | "escala_salarial_aeat"
  | "familiar_y_patrimonial"

export interface PerfilEstratificadoP21 {
  readonly id: string
  readonly estrato: EstratoPerfilP21
  readonly descripcion: string
  readonly origen: "cohorte_estratificada_sintetica_pendiente_captura_open"
  readonly hechos: HechosCorte1
  readonly huellaEntradaSha256: string
}

const RESIDENCIAS_COMUN: ReadonlyArray<Residencia> = [
  "andalucia",
  "aragon",
  "asturias",
  "illes-balears",
  "canarias",
  "cantabria",
  "castilla-la-mancha",
  "castilla-y-leon",
  "catalunya",
  "ceuta",
  "comunitat-valenciana",
  "extremadura",
  "galicia",
  "la-rioja",
  "madrid",
  "melilla",
  "murcia",
]

const trabajoAsalariado = (
  salarioBrutoCentimos: number,
  residencia: Residencia
): NonNullable<HechosCorte1["trabajo"]> => {
  // Cotización obrera estándar contingencias comunes + desempleo + FP (~6,47 % con tope orientativo).
  const ssCentimos = Math.min(
    Math.round((salarioBrutoCentimos * 647) / 10_000),
    375_000
  )
  return {
    rendimientoIntegroCentimos: salarioBrutoCentimos,
    gastos: {
      cotizacionesSeguridadSocialCentimos: ssCentimos,
      derechosPasivosCentimos: 0,
      colegiosHuerfanosCentimos: 0,
      cuotasSindicalesCentimos: 0,
      colegioProfesionalObligatorioCentimos: 0,
      defensaJuridicaCentimos: 0,
    },
    movilidadGeografica: sinMovilidad,
    discapacidadTrabajadorActivo: sinDiscapacidad,
    atribucionIncrementos: todoElTrabajo,
    prolongacionActividadLaboral: false,
    irregularConReduccionCentimos: 0,
    obtenidoEnCeutaMelilla: residencia === "ceuta" || residencia === "melilla",
  }
}

const hechosBase = (
  ejercicio: AnioFiscal,
  residencia: Residencia,
  extra?: Partial<HechosCorte1>
): HechosCorte1 => {
  const enCiudad = residencia === "ceuta" || residencia === "melilla"
  return {
    ejercicio,
    residencia,
    devengo: DEVENGO_ORDINARIO,
    contribuyente: { edad: 38, discapacidad: sinDiscapacidad },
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
    ceutaMelilla: enCiudad ? { _tag: "Residente" } : null,
    ...extra,
  }
}

const crearPerfil = (
  id: string,
  estrato: EstratoPerfilP21,
  descripcion: string,
  hechos: HechosCorte1
): PerfilEstratificadoP21 => ({
  id,
  estrato,
  descripcion,
  origen: "cohorte_estratificada_sintetica_pendiente_captura_open",
  hechos,
  huellaEntradaSha256: createHash("sha256")
    .update(JSON.stringify(hechos))
    .digest("hex"),
})

const TRAMOS_SALARIALES_AEAT_EUROS: ReadonlyArray<number> = [
  14_500, 16_800, 19_200, 22_500, 28_000, 36_000, 48_000, 65_000, 95_000,
  140_000,
]

export const COHORTE_ESTRATIFICADA_P21: ReadonlyArray<PerfilEstratificadoP21> =
  [
    // 1. Cobertura territorial completa 2025 (17 perfiles: 15 CCAA + Ceuta + Melilla, salario mediano 24.000 €)
    ...RESIDENCIAS_COMUN.map((res, idx) =>
      crearPerfil(
        `P21-T25-${String(idx + 1).padStart(2, "0")}`,
        "territorial_2025",
        `Asalariado mediano 24.000 € en ${res} (2025)`,
        hechosBase(2025, res, {
          trabajo: trabajoAsalariado(2_400_000, res),
        })
      )
    ),

    // 2. Cobertura territorial completa 2024 (17 perfiles: 15 CCAA + Ceuta + Melilla, salario 32.000 €)
    ...RESIDENCIAS_COMUN.map((res, idx) =>
      crearPerfil(
        `P21-T24-${String(idx + 1).padStart(2, "0")}`,
        "territorial_2024",
        `Asalariado 32.000 € en ${res} (2024)`,
        hechosBase(2024, res, {
          trabajo: trabajoAsalariado(3_200_000, res),
        })
      )
    ),

    // 3. Escala salarial AEAT (10 tramos en Madrid 2025 + 10 tramos en Cataluña 2025 = 20 perfiles)
    ...TRAMOS_SALARIALES_AEAT_EUROS.map((euros, idx) =>
      crearPerfil(
        `P21-MAD-${String(idx + 1).padStart(2, "0")}`,
        "escala_salarial_aeat",
        `Escala salarial Madrid 2025: ${euros} €`,
        hechosBase(2025, "madrid", {
          trabajo: trabajoAsalariado(euros * 100, "madrid"),
        })
      )
    ),
    ...TRAMOS_SALARIALES_AEAT_EUROS.map((euros, idx) =>
      crearPerfil(
        `P21-CAT-${String(idx + 1).padStart(2, "0")}`,
        "escala_salarial_aeat",
        `Escala salarial Cataluña 2025: ${euros} €`,
        hechosBase(2025, "catalunya", {
          trabajo: trabajoAsalariado(euros * 100, "catalunya"),
        })
      )
    ),

    // 4. Perfiles familiares, vivienda, ahorro y deducciones comunes (14 perfiles)
    crearPerfil(
      "P21-FAM-01",
      "familiar_y_patrimonial",
      "Madrid 2025 · 1 hijo menor de 3 años (2 titulares) + nacimiento autonómico",
      hechosBase(2025, "madrid", {
        trabajo: trabajoAsalariado(3_000_000, "madrid"),
        descendientes: [
          {
            edad: 1,
            discapacidad: sinDiscapacidad,
            rentasAnualesExcluidasExentasCentimos: 0,
            presentaDeclaracionConRentasSuperioresA1800: false,
            titulares: 2,
            convive: true,
            fallecidoEnElEjercicio: false,
            adopcionOAcogimiento: null,
            fechaNacimiento: null,
          },
        ],
        deduccionesAutonomicas2025: [
          {
            codigo: "madrid_nacimiento_adopcion_hijos",
            unidades: 1,
            titularesConDerecho: 2,
            modalidad: {
              unidadFamiliar: { miembros: 3, basesImponiblesRestoCentimos: 0 },
            },
          },
        ],
      })
    ),
    crearPerfil(
      "P21-FAM-02",
      "familiar_y_patrimonial",
      "Andalucía 2025 · Alquiler vivienda habitual (BI < 25.000 €)",
      hechosBase(2025, "andalucia", {
        trabajo: trabajoAsalariado(2_200_000, "andalucia"),
        deduccionesAutonomicas2025: [
          {
            codigo: "andalucia_alquiler_vivienda_habitual",
            baseCentimos: 720_000,
          },
        ],
      })
    ),
    crearPerfil(
      "P21-FAM-03",
      "familiar_y_patrimonial",
      "Cataluña 2025 · Familia monoparental en alquiler + 2 hijos",
      hechosBase(2025, "catalunya", {
        trabajo: trabajoAsalariado(3_400_000, "catalunya"),
        descendientes: [
          {
            edad: 7,
            discapacidad: sinDiscapacidad,
            rentasAnualesExcluidasExentasCentimos: 0,
            presentaDeclaracionConRentasSuperioresA1800: false,
            titulares: 1,
            convive: true,
            fallecidoEnElEjercicio: false,
            adopcionOAcogimiento: null,
            fechaNacimiento: null,
          },
          {
            edad: 4,
            discapacidad: sinDiscapacidad,
            rentasAnualesExcluidasExentasCentimos: 0,
            presentaDeclaracionConRentasSuperioresA1800: false,
            titulares: 1,
            convive: true,
            fallecidoEnElEjercicio: false,
            adopcionOAcogimiento: null,
            fechaNacimiento: null,
          },
        ],
        deduccionesAutonomicas2025: [
          {
            codigo: "cataluna_alquiler_vivienda_habitual",
            baseCentimos: 960_000,
            modalidad: { colectivoCualificado: true },
          },
        ],
      })
    ),
    crearPerfil(
      "P21-FAM-04",
      "familiar_y_patrimonial",
      "Comunitat Valenciana 2025 · 3 hijos (familia numerosa) + plan pensiones 1.500 €",
      hechosBase(2025, "comunitat-valenciana", {
        trabajo: trabajoAsalariado(4_200_000, "comunitat-valenciana"),
        aportacionesPrevisionSocialCentimos: 150_000,
        descendientes: [10, 7, 2].map((edad) => ({
          edad,
          discapacidad: sinDiscapacidad,
          rentasAnualesExcluidasExentasCentimos: 0,
          presentaDeclaracionConRentasSuperioresA1800: false,
          titulares: 2,
          convive: true,
          fallecidoEnElEjercicio: false,
          adopcionOAcogimiento: null,
          fechaNacimiento: null,
        })),
      })
    ),
    crearPerfil(
      "P21-FAM-05",
      "familiar_y_patrimonial",
      "Galicia 2025 · Ascendiente de 78 años conviviente",
      hechosBase(2025, "galicia", {
        trabajo: trabajoAsalariado(2_900_000, "galicia"),
        ascendientes: [
          {
            edad: 78,
            discapacidad: sinDiscapacidad,
            rentasAnualesExcluidasExentasCentimos: 0,
            presentaDeclaracionConRentasSuperioresA1800: false,
            titulares: 1,
            diasConvivencia: 365,
            fallecimiento: null,
          },
        ],
      })
    ),
    crearPerfil(
      "P21-FAM-06",
      "familiar_y_patrimonial",
      "Madrid 2025 · Contribuyente trabajador activo con discapacidad 33 %",
      hechosBase(2025, "madrid", {
        contribuyente: {
          edad: 42,
          discapacidad: discapacidad33a64({
            necesitaAyudaOMovilidadReducida: false,
          }),
        },
        trabajo: {
          ...trabajoAsalariado(2_800_000, "madrid"),
          discapacidadTrabajadorActivo: discapacidad33a64({
            necesitaAyudaOMovilidadReducida: false,
          }),
        },
      })
    ),
    crearPerfil(
      "P21-FAM-07",
      "familiar_y_patrimonial",
      "Castilla y León 2025 · Contribuyente jubilado >65 con discapacidad 65 % + ahorro",
      hechosBase(2025, "castilla-y-leon", {
        contribuyente: { edad: 68, discapacidad: discapacidad65OMas },
        trabajo: trabajoAsalariado(2_100_000, "castilla-y-leon"),
        capitalMobiliario: [
          {
            rendimientoIntegroCentimos: 350_000,
            gastosDeduciblesCentimos: 0,
            origen: { _tag: "CesionCapitales", entidadVinculada: false },
            obtenidoEnCeutaMelilla: false,
          },
        ],
      })
    ),
    crearPerfil(
      "P21-FAM-08",
      "familiar_y_patrimonial",
      "Aragón 2025 · Hipoteca DT 18.ª (6.000 € pagados) + donativos 300 €",
      hechosBase(2025, "aragon", {
        trabajo: trabajoAsalariado(3_500_000, "aragon"),
        deduccionesEstatales: {
          viviendaHabitual: {
            inversiones: [
              {
                _tag: "AdquisicionOConstruccion",
                cantidadesCentimos: 600_000,
                anteriorA2013: true,
              },
            ],
            deduccionPreviaA2013: { _tag: "Practicada" },
            tramoAutonomico: { _tag: "Supletorio" },
          },
          donativos: {
            ley49: [
              {
                entidad: "Fundación general",
                importeCentimos: 30_000,
                plurianual: false,
                actividadPrioritaria: false,
              },
            ],
            fundacionesNoLey49Centimos: 0,
            partidosPoliticosCentimos: 0,
          },
        },
      })
    ),
    crearPerfil(
      "P21-FAM-09",
      "familiar_y_patrimonial",
      "Murcia 2025 · Asalariado en alquiler + intereses + transmisión acciones con ganancia",
      hechosBase(2025, "murcia", {
        trabajo: trabajoAsalariado(2_600_000, "murcia"),
        capitalMobiliario: [
          {
            rendimientoIntegroCentimos: 120_000,
            gastosDeduciblesCentimos: 0,
            origen: { _tag: "CesionCapitales", entidadVinculada: false },
            obtenidoEnCeutaMelilla: false,
          },
        ],
        transmisiones: [
          {
            naturaleza: "valores",
            resultadoCentimos: 450_000,
            antiguedad: { _tag: "MasDeUnAnio" },
            adquisicionOnerosa: true,
            operacionConVinculado: false,
            recompraValoresHomogeneos: false,
            reinversionRentaVitalicia: false,
            viviendaHabitual: false,
            obtenidaEnCeutaMelilla: false,
          },
        ],
        deduccionesAutonomicas2025: [
          {
            codigo: "murcia_arrendamiento_vivienda_habitual",
            baseCentimos: 600_000,
          },
        ],
      })
    ),
    crearPerfil(
      "P21-FAM-10",
      "familiar_y_patrimonial",
      "Asturias 2025 · Joven en alquiler (colectivo protegido 30 %)",
      hechosBase(2025, "asturias", {
        contribuyente: { edad: 29, discapacidad: sinDiscapacidad },
        trabajo: trabajoAsalariado(2_300_000, "asturias"),
        deduccionesAutonomicas2025: [
          {
            codigo: "asturias_arrendamiento_vivienda_habitual",
            baseCentimos: 600_000,
            modalidad: { colectivoCualificado: true },
          },
        ],
      })
    ),
    crearPerfil(
      "P21-FAM-11",
      "familiar_y_patrimonial",
      "Illes Balears 2025 · Alquiler colectivo cualificado + alquiler local",
      hechosBase(2025, "illes-balears", {
        contribuyente: { edad: 28, discapacidad: sinDiscapacidad },
        trabajo: trabajoAsalariado(2_500_000, "illes-balears"),
        capitalInmobiliario: [
          {
            _tag: "Neto",
            rendimientoNetoCentimos: 400_000,
            irregularConReduccionCentimos: 0,
            obtenidoEnCeutaMelilla: false,
          },
        ],
        deduccionesAutonomicas2025: [
          {
            codigo: "balears_arrendamiento_vivienda_habitual",
            baseCentimos: 720_000,
            modalidad: { colectivoCualificado: true },
          },
        ],
      })
    ),
    crearPerfil(
      "P21-FAM-12",
      "familiar_y_patrimonial",
      "Extremadura 2025 · Anualidad por alimentos a hijo sin mínimo (4.800 €)",
      hechosBase(2025, "extremadura", {
        trabajo: trabajoAsalariado(3_600_000, "extremadura"),
        anualidadesAlimentosHijos: {
          importeCentimos: 480_000,
          perceptores: [{ _tag: "SinMinimo" }],
        },
      })
    ),
    crearPerfil(
      "P21-FAM-13",
      "familiar_y_patrimonial",
      "Canarias 2025 · Familia numerosa especial (4 hijos) + ahorro",
      hechosBase(2025, "canarias", {
        trabajo: trabajoAsalariado(4_500_000, "canarias"),
        descendientes: [14, 11, 8, 4].map((edad) => ({
          edad,
          discapacidad: sinDiscapacidad,
          rentasAnualesExcluidasExentasCentimos: 0,
          presentaDeclaracionConRentasSuperioresA1800: false,
          titulares: 1,
          convive: true,
          fallecidoEnElEjercicio: false,
          adopcionOAcogimiento: null,
          fechaNacimiento: null,
        })),
        deduccionesAutonomicas2025: [
          {
            codigo: "canarias_familia_numerosa",
            modalidad: { categoriaFamiliaNumerosa: "especial" },
          },
        ],
      })
    ),
    crearPerfil(
      "P21-FAM-14",
      "familiar_y_patrimonial",
      "La Rioja 2025 · Enfermedad celiaca (2 personas) + plan pensiones 1.200 €",
      hechosBase(2025, "la-rioja", {
        trabajo: trabajoAsalariado(2_800_000, "la-rioja"),
        aportacionesPrevisionSocialCentimos: 120_000,
        deduccionesAutonomicas2025: [
          { codigo: "rioja_enfermedad_celiaca", unidades: 2 },
        ],
      })
    ),
  ]

export const HUELLA_COHORTE_P21_SHA256 = createHash("sha256")
  .update(
    JSON.stringify(
      COHORTE_ESTRATIFICADA_P21.map((p) => [p.id, p.huellaEntradaSha256])
    )
  )
  .digest("hex")
