import { type Comunidad2025, siempre } from "../comunidad"
import { type Cuantia, eur } from "../cuantia"
import {
  catalogoConBiHasta,
  catalogoSi,
  type Hechos,
  type Persona,
} from "../hechos"

/**
 * BI menos los mínimos estatales del contribuyente (0511) y por descendientes (0513): la renta que
 * varias fichas limitan a 21.000 € en individual (págs. 61, 66 y 72).
 */
const rentaSinMinimos = (h: Hechos): bigint => {
  const { minimoContribuyenteEstatal, minimoDescendientesEstatal } = h.caso
  if (
    minimoContribuyenteEstatal === null ||
    minimoDescendientesEstatal === null
  )
    return h.exige(
      "los mínimos estatales del contribuyente (casilla 0511) y por descendientes (casilla 0513)"
    )
  return h.bi - minimoContribuyenteEstatal - minimoDescendientesEstatal
}

/** Límite por descendiente en individual según la BI o la familia numerosa (págs. 73-77 y 84-88). */
const limitePorDescendiente = (
  h: Hechos,
  [bajo, medio, alto, numerosa]: readonly [bigint, bigint, bigint, bigint]
): bigint => {
  h.biHasta(h.numerosa !== undefined ? 3_000_000n : 1_250_000n)
  if (h.numerosa !== undefined) return numerosa
  return h.bi <= 650_000n ? bajo : h.bi <= 1_000_000n ? medio : alto
}

/**
 * Apoyo y autonomía (págs. 84-88): 25 % del gasto hasta el límite, menos después las ayudas. En
 * consorcio conyugal, gasto y ayuda comunes se atribuyen por mitades antes del límite.
 */
const apoyo = (h: Hechos, admite: (p: Persona) => boolean): Cuantia => {
  const limite = eur(
    limitePorDescendiente(h, [10_000n, 8_000n, 5_000n, 30_000n])
  )
  return h.porPersona((p) =>
    admite(p)
      ? p.gasto
          .entre(p.titulares)
          .porcentaje(2500n)
          .hasta(limite)
          .menos(p.ayudas.entre(p.titulares))
      : eur(0n)
  )
}

export const aragon: Comunidad2025 = {
  reglas: {
    // Págs. 61-63: desde el tercer hijo, 500 €, o 600 € con renta hasta 21.000 €; 600 y 720 € en
    // fiscalidad diferenciada.
    aragon_nacimiento_adopcion_tercer_hijo_sucesivos: (h) => {
      const importe =
        rentaSinMinimos(h) <= 2_100_000n
          ? h.municipio
            ? 72_000n
            : 60_000n
          : h.municipio
            ? 60_000n
            : 50_000n
      return h.repartida((p) => eur(p.orden >= 3 ? importe : 0n))
    },

    // Págs. 66-67: 150 € (300 € en fiscalidad diferenciada) por el cuidado. El catálogo dice «por
    // persona» y el art. 110-5 y el Manual no: con varias, el importe queda abierto.
    aragon_cuidado_personas_dependientes: (h) => {
      h.rentaHasta(
        rentaSinMinimos(h),
        2_100_000n,
        "BI menos los mínimos del contribuyente y por descendientes"
      )
      if (h.unidades > 1n)
        h.declarar(
          "la cuantía es por el cuidado de personas dependientes y la norma no dice si se repite por cada una (pág. 66)"
        )
      return eur(h.municipio ? 30_000n : 15_000n).entre(h.titulares)
    },

    // Págs. 67-68.
    aragon_donaciones_ecologicas_idi: (h) =>
      h.basePropia.porcentaje(2000n).hasta(h.cuota.porcentaje(1000n)),

    // Págs. 73-77: el gasto hasta el límite, menos las becas y ayudas de ese descendiente. La
    // fiscalidad diferenciada sube cada límite un 20 %.
    aragon_libros_texto_material_escolar: (h) => {
      const limite = eur(
        limitePorDescendiente(h, [5_000n, 3_750n, 2_500n, 7_500n])
      ).por(h.municipio ? 6n : 1n, h.municipio ? 5n : 1n)
      return h.porPersona((p) =>
        p.gasto
          .entre(p.titulares)
          .hasta(limite)
          .menos(p.ayudas.entre(p.titulares))
      )
    },

    // Págs. 63-64 y 64-66: el segundo importe es el de la fiscalidad diferenciada.
    aragon_nacimiento_adopcion_hijo_discapacidad_33: (h) =>
      eur(h.municipio ? 24_000n : 20_000n)
        .por(h.unidades)
        .entre(h.titulares),
    aragon_adopcion_internacional: (h) =>
      eur(h.municipio ? 72_000n : 60_000n)
        .por(h.unidades)
        .entre(h.titulares),

    // Págs. 79-80: el doble con BI hasta 23.000 €.
    aragon_primer_segundo_hijo_poblaciones_menos_10000: (h) =>
      h
        .repartida((p) =>
          eur(p.orden === 1 ? 10_000n : p.orden === 2 ? 15_000n : 0n)
        )
        .por(h.bi <= 2_300_000n ? 2n : 1n),

    // Págs. 80-82: la ley y el catálogo limitan las bases liquidables; el Manual cita las casillas
    // de las imponibles. La mitad de límite el año en que cumple 3.
    aragon_guarderia_menores_3: (h) => {
      h.rentaHasta(h.caso.biAhorro, 400_000n, "BI del ahorro")
      const conRenta = (renta: bigint, nombre: string) => () => {
        h.rentaMenorDe(renta, 3_500_000n, nombre)
        const personas = h.personasHasta(3)
        if (
          h.devengoAntesDe("2025-12-31") &&
          personas.some((p) => p.edad === 3)
        )
          h.declarar(
            "con devengo anterior al 31-12 un hijo de 3 años puede haberlos cumplido el año anterior y ya no dar derecho (pág. 80)"
          )
        const [entero, mitad] = h.municipio
          ? [30_000n, 15_000n]
          : [25_000n, 12_500n]
        return h.repartida((p) =>
          p.gastoHasta(1500n, p.edad === 3 ? mitad : entero)
        )
      }
      return h.lecturas(
        "el límite de 35.000,00 € se cumple con las bases liquidables y no con las imponibles, o al revés (la ley dice liquidables; la AEAT cita las casillas 0435 y 0460)",
        conRenta(h.bl, "bases liquidables"),
        conRenta(h.bi, "BI")
      )
    },

    aragon_clases_apoyo_refuerzo: (h) => apoyo(h, () => true),

    // Págs. 86-88: solo los descendientes menores de edad con discapacidad del 65 % o más.
    aragon_formacion_autonomia_menores_discapacidad: (h) =>
      apoyo(
        h,
        (p) => p.edad < 18 && p.discapacidadAcreditada === "Discapacidad65OMas"
      ),

    // Págs. 71-73: primera vivienda en núcleo rural de menores de 36 años (0511 de 5.550 €), 7,5 %
    // en fiscalidad diferenciada, sobre la base máxima estatal de 2012.
    aragon_vivienda_nucleos_rurales: (h) => {
      h.menorDe(36)
      const descendientes = h.caso.minimoDescendientesEstatal
      const renta = h.bi - 555_000n - (descendientes ?? 0n)
      if (renta > 2_100_000n) {
        // Sin la 0513, el mínimo estatal total (0519) la incluye: por encima con él, sin derecho.
        if (
          descendientes === null &&
          (h.caso.minimoEstatal === null ||
            h.bi - h.caso.minimoEstatal <= 2_100_000n)
        )
          h.declarar(
            "el límite de 21.000 € depende del mínimo estatal por descendientes (casilla 0513), que la entrada no trae"
          )
        h.rentaHasta(
          renta,
          2_100_000n,
          "BI menos los mínimos del contribuyente y por descendientes"
        )
      }
      return h.basePropia
        .hasta(eur(904_000n))
        .porcentaje(h.municipio ? 750n : 500n)
    },

    // DL 1/2005, art. 110-14.
    aragon_mayores_70: catalogoSi((h) => {
      h.edadDesde(70)
      h.biHasta(2_300_000n)
    }),

    // Pág. 88.
    aragon_residencia_determinados_municipios: catalogoSi((h) => {
      h.rentaMenorDe(h.bl, 3_500_000n, "bases liquidables")
      h.rentaHasta(h.caso.biAhorro, 400_000n, "BI del ahorro")
    }),

    aragon_arrendamiento_dacion_pago: catalogoConBiHasta(1_500_000n),
  },
  incompatibles: [
    {
      fichas: ["aragon_primer_segundo_hijo_poblaciones_menos_10000"],
      con: ["aragon_nacimiento_adopcion_hijo_discapacidad_33"],
      motivo:
        "Aragón: primer o segundo hijo en municipio de menos de 10.000 habitantes es incompatible con nacimiento o adopción de hijo con discapacidad respecto del mismo hijo (Manual Renta 2025, págs. 64 y 80; DL 1/2005, art. 110-16.3).",
      mismoHecho: siempre,
    },
    {
      fichas: [
        "aragon_inversion_acciones_mab",
        "aragon_inversion_entidades_nuevas_reciente_creacion",
        "aragon_inversion_economia_social",
      ],
      motivo:
        "Aragón: las deducciones por inversión en el mercado alternativo bursátil, en entidades nuevas y en economía social son incompatibles para las mismas inversiones (Manual Renta 2025, págs. 69, 71 y 84).",
      mismoHecho: siempre,
    },
  ],
}
