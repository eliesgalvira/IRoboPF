import {
  type Comunidad2025,
  EFICIENCIA_ENERGETICA_ESTATAL,
  INVERSION_VIVIENDA_ESTATAL,
  siempre,
} from "../comunidad"
import { type Cuantia, eur } from "../cuantia"
import { catalogoSi, type Hechos } from "../hechos"

/** Bases liquidables menos el mínimo autonómico (casillas 0500, 0510 y 0520), inferior a `techo`. */
const rentaMenorDe = (h: Hechos, techo: bigint): void =>
  h.rentaMenorDe(
    h.bl - h.minimoAutonomico,
    techo,
    "bases liquidables menos mínimo"
  )

/**
 * En individual, la mitad a cada progenitor aunque el otro no tenga derecho; con un solo progenitor
 * la norma no dice si hay prorrateo.
 */
const porProgenitor = (h: Hechos, total: Cuantia, pagina: string): Cuantia => {
  h.progenitores()
  return h.titulares === 1n
    ? h.declarar(
        `la deducción se prorratea por mitad a cada progenitor (${pagina}), y con un solo progenitor la norma no fija el importe`
      )
    : total.entre(2n)
}

const ENTIDADES_NUEVAS =
  "cantabria_inversion_entidades_nuevas_reciente_creacion"

export const cantabria: Comunidad2025 = {
  reglas: {
    // Pág. 220: en individual se prorratea siempre por mitad.
    cantabria_nacimiento_adopcion_hijos: (h) =>
      eur(h.importeDeCatalogo).por(h.unidadesOCero(1n)).entre(2n),

    // Págs. 216-217: 600 € con discapacidad propia del 65 %.
    cantabria_gastos_enfermedad: (h) => {
      const gasto = h.basePropia
      rentaMenorDe(h, 2_294_600n)
      return gasto.porcentaje(1000n).hasta(eur(h.con65 ? 60_000n : 50_000n))
    },

    // Pág. 219.
    cantabria_familias_monoparentales: (h) => {
      rentaMenorDe(h, 3_148_500n)
      return eur(20_000n)
    },

    // Págs. 213-214: `unidades` es el máximo de menores acogidos a la vez.
    cantabria_acogimiento_familiar_menores: (h) =>
      eur(24_000n).por(h.unidades).hasta(eur(120_000n)).entre(h.titulares),

    // Págs. 217-219 y 222-223: la norma prorratea según lo pagado por cada progenitor y aquí se
    // reparte por igual; con pagos desiguales, importe declarado.
    cantabria_gastos_guarderia: (h) =>
      h.repartida((p) => p.gastoHasta(1500n, 30_000n)),
    cantabria_guarderia_municipios_riesgo_despoblamiento: (h) =>
      h.repartida((p) => p.gastoHasta(3000n, 60_000n)),

    // Págs. 212-213: la base es lo que queda del 10 % de las bases liquidables tras las bases de los
    // donativos estatales. Si no caben las dos clases, la norma no dice cuál se aplica antes.
    cantabria_donativos_fundaciones_fondo_cantabria_coopera_discapacidad: (
      h
    ) => {
      const { general, fondo } = h.bases("general", "fondo")
      const hueco = h.porcentajeDeBases(1000n).menos(h.basesEstatales)
      return h.lecturas(
        "los donativos a los dos tipos superan juntos la base que queda y la norma no fija cuál se aplica antes (págs. 212-213)",
        () =>
          general
            .hasta(hueco)
            .porcentaje(1500n)
            .mas(fondo.hasta(hueco.menos(general)).porcentaje(1200n)),
        () =>
          fondo
            .hasta(hueco)
            .porcentaje(1200n)
            .mas(general.hasta(hueco.menos(fondo)).porcentaje(1500n))
      )
    },

    // Págs. 226-228: capital de socio, donación para la actividad y donación para su difusión.
    cantabria_inversiones_donaciones_economia_social: (h) => {
      const { socio, actividad, difusion } = h.bases(
        "socio",
        "actividad",
        "difusion"
      )
      return socio
        .porcentaje(2000n)
        .mas(actividad.porcentaje(5000n))
        .mas(difusion.porcentaje(2500n))
        .hasta(eur(300_000n))
    },

    // Págs. 228-229: libros y 15 % de idiomas, hasta 200 € por unidad familiar.
    cantabria_gastos_educacion: (h) => {
      const { libros, idiomas } = h.bases("libros", "idiomas")
      return porProgenitor(
        h,
        libros.mas(idiomas.porcentaje(1500n)).hasta(eur(20_000n)),
        "pág. 229"
      )
    },

    // Págs. 210-212: lo pendiente de 2023 y 2024 se aplica antes, dentro del mismo límite.
    cantabria_obras_mejora: (h) =>
      h.saldoAnterior
        .mas(h.basePropia.menos(h.ayudas).porcentaje(1500n))
        .hasta(eur(h.con65 ? 150_000n : 100_000n)),

    // Págs. 220-221.
    cantabria_arrendamiento_municipios_riesgo_despoblamiento: (h) =>
      h.basePropia.porcentaje(2000n).hasta(eur(60_000n)),

    // Págs. 236-237.
    cantabria_arrendamiento_viviendas_vacias: (h) =>
      h.porViviendaVacia(50_000n, 3),

    // Págs. 214-216.
    [ENTIDADES_NUEVAS]: (h) =>
      h.basePropia.porcentaje(1500n).hasta(eur(100_000n)),

    // Págs. 231-234: valor de adquisición con gastos y tributos, sin máximo.
    cantabria_inversiones_nuevos_contribuyentes_extranjero: (h) =>
      h.basePropia.porcentaje(2000n),

    // Págs. 225-226.
    cantabria_residencia_municipio_riesgo_despoblamiento: (h) => {
      h.menorDe(40)
      return h.cuota.porcentaje(2000n).hasta(eur(50_000n))
    },

    // Págs. 223-224: el año del traslado y el siguiente.
    cantabria_traslado_residencia_motivos_laborales_despoblamiento: (h) => {
      h.ejercicioOrigen(2024)
      return eur(50_000n).hasta(h.cuotaTrabajoActividades)
    },

    // Págs. 234-236: 25 % hasta 1.500 € por motivos laborales. Lo no deducido en los cuatro
    // ejercicios anteriores va por importe declarado.
    cantabria_desplazamiento_permanencia_nuevos_residentes: (h) =>
      h.colectivo
        ? h.basePropia.porcentaje(2500n).hasta(eur(150_000n))
        : h.basePropia.porcentaje(1000n).hasta(eur(100_000n)),

    // Págs. 224-225.
    cantabria_traslado_estudios_despoblamiento: (h) =>
      porProgenitor(
        h,
        h.porPersona((p) => eur(p.edad < 25 ? 20_000n : 0n)),
        "pág. 225"
      ),

    // Págs. 229-231.
    cantabria_ayuda_domestica: (h) => {
      if (h.titulares > 1n)
        h.declarar(
          "con dos empleadores el reparto de pagos y límite depende de si emplean a la misma persona o a distintas a la vez (pág. 231)"
        )
      return h.base.porcentaje(2000n).hasta(eur(30_000n))
    },

    // DL 62/2008, art. 2.1: menores de 36 años, desde 65 años o con discapacidad del 65 %.
    cantabria_arrendamiento_jovenes_mayores_discapacidad: catalogoSi((h) => {
      const { edad, discapacidad } = h.caso
      if (
        edad !== undefined &&
        discapacidad !== undefined &&
        edad >= 36 &&
        edad < 65 &&
        !h.con65
      )
        h.sinDerecho(`edad (${edad}) de 36 a 64 años sin discapacidad >= 65 %`)
    }),
  },
  incompatibles: [
    {
      fichas: ["cantabria_obras_mejora"],
      con: [INVERSION_VIVIENDA_ESTATAL, EFICIENCIA_ENERGETICA_ESTATAL],
      motivo:
        "Cantabria: las cantidades con derecho a la deducción estatal por inversión en vivienda habitual o por obras de eficiencia energética no dan derecho a la de obras de mejora (Manual Renta 2025, pág. 211).",
      mismoHecho: (s) => (s.baseCentimos ?? 0n) > 0n,
    },
    {
      fichas: [
        "cantabria_arrendamiento_jovenes_mayores_discapacidad",
        "cantabria_arrendamiento_municipios_riesgo_despoblamiento",
      ],
      motivo:
        "Cantabria: arrendamiento por jóvenes/mayores/discapacidad es incompatible con arrendamiento en municipios en riesgo de despoblamiento sobre la misma vivienda habitual (Manual Renta 2025, págs. 208 y 221).",
      mismoHecho: siempre,
    },
    {
      fichas: [
        "cantabria_gastos_guarderia",
        "cantabria_guarderia_municipios_riesgo_despoblamiento",
      ],
      motivo:
        "Cantabria: gastos de guardería general es incompatible con gastos de guardería en municipios en riesgo de despoblamiento (Manual Renta 2025, págs. 218 y 223).",
    },
    {
      fichas: [
        "cantabria_cuidado_familiares",
        "cantabria_nacimiento_adopcion_hijos",
      ],
      motivo:
        "Cantabria: cuidado de familiares y nacimiento o adopción son incompatibles por los mismos hijos menores de tres años sin discapacidad del 65 % (Manual Renta 2025, págs. 209 y 220).",
      mismoHecho: siempre,
    },
    {
      fichas: ["cantabria_inversiones_donaciones_economia_social"],
      con: [
        "cantabria_donativos_fundaciones_fondo_cantabria_coopera_discapacidad",
        ENTIDADES_NUEVAS,
      ],
      motivo:
        "Cantabria: las mismas cantidades no dan derecho a la deducción por economía social y a la de donativos a fundaciones o la de entidades nuevas (Manual Renta 2025, págs. 213, 216 y 228).",
      mismoHecho: siempre,
    },
    {
      fichas: [
        ENTIDADES_NUEVAS,
        "cantabria_inversiones_nuevos_contribuyentes_extranjero",
      ],
      motivo:
        "Cantabria: la inversión en entidades nuevas y la de nuevos contribuyentes procedentes del extranjero son incompatibles para las mismas inversiones (Manual Renta 2025, págs. 216, 233 y 234).",
      mismoHecho: siempre,
    },
  ],
}
