import { type Comunidad2025, siempre } from "../comunidad"
import { type Cuantia, eur } from "../cuantia"
import { catalogoConBiHasta, catalogoSi, type Hechos } from "../hechos"

const TECHO_BI = 2_700_000n

/**
 * Cálculo sobre la BI menos el mínimo por descendientes autonómico (casilla 0514). Sin esa casilla
 * se calcula con sus dos extremos, ninguno y todo el mínimo autonómico (0520), y solo se declara si
 * no dan lo mismo.
 */
const conRentaDescendientes = (
  h: Hechos,
  regla: (renta: bigint) => Cuantia
): Cuantia => {
  const { minimoDescendientesAutonomico, minimoAutonomico } = h.caso
  return minimoDescendientesAutonomico !== null
    ? regla(h.bi - minimoDescendientesAutonomico)
    : h.lecturas(
        "el importe depende del mínimo por descendientes (casilla 0514), que la entrada no trae",
        () => regla(h.bi),
        () => regla(minimoAutonomico === null ? 0n : h.bi - minimoAutonomico)
      )
}

const alquiler = (h: Hechos, cuantia: () => Cuantia): Cuantia =>
  conRentaDescendientes(h, (renta) => {
    h.rentaHasta(renta, 1_250_000n, "BI menos mínimo por descendientes")
    return cuantia()
  })

/**
 * Arts. 9 bis a 9 quinquies (págs. 254-260): el límite se prorratea por los días del contrato y
 * entre quienes tienen derecho por la misma vivienda. Con varios contratos, importe declarado.
 */
const alquilerProrrateado = (h: Hechos): Cuantia =>
  alquiler(h, () =>
    h.base
      .porcentaje(1500n)
      .hasta(eur(50_000n).por(h.diasContrato, h.diasPeriodo).entre(h.titulares))
  )

const ALQUILERES = [
  "clm_arrendamiento_menores_36",
  "clm_arrendamiento_dacion_pago",
  "clm_arrendamiento_familias_numerosas",
  "clm_arrendamiento_familias_monoparentales",
  "clm_arrendamiento_personas_discapacidad",
]

export const castillaLaMancha: Comunidad2025 = {
  reglas: {
    // Págs. 239-240: el segundo importe es con algún miembro con discapacidad del 65 %.
    clm_familia_numerosa: (h) => {
      h.biHasta(TECHO_BI)
      const [general, con65] =
        h.categoriaNumerosa === "especial"
          ? [40_000n, 90_000n]
          : [20_000n, 30_000n]
      return eur(h.modalidad.discapacidad65 === true ? con65 : general).entre(
        h.titulares
      )
    },

    // Págs. 238-239: por parto o adopción, según sea de uno, de dos o de más hijos.
    clm_nacimiento_adopcion_hijos: (h) => {
      h.biHasta(TECHO_BI)
      const hijos = h.unidades
      return (
        h.partoMultiple(hijos)
          ? eur(hijos === 2n ? 50_000n : 90_000n)
          : eur(10_000n).por(hijos)
      ).entre(h.titulares)
    },

    // Págs. 240-241.
    clm_familia_monoparental: (h) => {
      h.biHasta(TECHO_BI)
      return eur(20_000n)
    },

    // Págs. 244-246: la mitad de límite el año en que cumple 3.
    clm_gastos_guarderia: (h) => {
      h.biHasta(TECHO_BI)
      const personas = h.personasHasta(3)
      if (h.devengoAntesDe("2025-12-31") && personas.some((p) => p.edad === 3))
        h.declarar(
          "con devengo anterior al 31-12 un hijo de 3 años puede haberlos cumplido el año anterior y ya no dar derecho (pág. 245)"
        )
      return h.repartida((p) =>
        p.gastoHasta(3000n, p.edad === 3 ? 25_000n : 50_000n)
      )
    },

    // Págs. 249-250.
    clm_cuidado_ascendientes_mayores_75: (h) => {
      h.biHasta(TECHO_BI)
      return eur(15_000n).por(h.unidades).entre(h.titulares)
    },

    // Págs. 250-251.
    clm_acogimiento_familiar_no_remunerado_menores: (h) => {
      h.biHasta(1_250_000n)
      return h.porAcogidoMasDe(183, [50_000n, 60_000n])
    },

    // Págs. 251-252.
    clm_acogimiento_no_remunerado_mayores_65_discapacidad: (h) => {
      h.biHasta(1_250_000n)
      return h.porAcogidoMasDe(183, [60_000n])
    },

    // Págs. 260-261: sin límite de renta.
    clm_donaciones_cooperacion_lucha_pobreza_discapacidad: (h) =>
      h.basePropia.hasta(h.porcentajeDeBases(1000n)).porcentaje(1500n),

    // Págs. 261-262.
    clm_donaciones_idi_innovacion_empresarial: (h) =>
      h.basePropia.porcentaje(1500n).hasta(h.cuota.porcentaje(1000n)),

    // Págs. 262-264: el valor de los bienes donados, lo dado para conservarlos y el mecenazgo.
    clm_donaciones_bienes_culturales_mecenazgo: (h) =>
      h.basePropia.hasta(h.porcentajeDeBases(1000n)).porcentaje(1500n),

    // Págs. 278-280: menores de 36 años, también el año en que los cumplen; 2025 es el primer año.
    clm_ahorro_inversion_primera_vivienda: (h) => {
      h.edadHasta(36)
      if (h.edad === 36 && h.devengoAntesDe("2025-12-31"))
        h.declarar(
          "con devengo anterior al 31-12 y 36 años, el contribuyente puede haberlos cumplido el año anterior (pág. 279)"
        )
      h.biHasta(TECHO_BI)
      return h.basePropia.porcentaje(1500n).hasta(eur(75_000n))
    },

    clm_arrendamiento_dacion_pago: alquilerProrrateado,
    clm_arrendamiento_familias_numerosas: alquilerProrrateado,
    clm_arrendamiento_familias_monoparentales: alquilerProrrateado,
    clm_arrendamiento_personas_discapacidad: (h) => {
      if (h.discapacidad._tag !== "Discapacidad65OMas")
        h.sinDerecho("discapacidad del contribuyente inferior al 65 %")
      return alquilerProrrateado(h)
    },
    // Págs. 252-254: 20 % hasta 612 € en municipios pequeños o alejados; no se prorratea.
    clm_arrendamiento_menores_36: (h) => {
      h.menorDe(36)
      return alquiler(h, () =>
        h.municipio
          ? h.basePropia.porcentaje(2000n).hasta(eur(61_200n))
          : h.basePropia.porcentaje(1500n).hasta(eur(50_000n))
      )
    },

    // Págs. 264-265: intereses de préstamos a tipo variable.
    clm_intereses_primera_vivienda_menores_40: (h) => {
      h.menorDe(40)
      h.biHasta(TECHO_BI)
      return h.basePropia.hasta(eur(h.bi <= 1_250_000n ? 15_000n : 10_000n))
    },

    // Págs. 269-272: `saldoBaseCentimos` es lo que queda del máximo por vivienda (180.000 € o su
    // coste sin subvenciones, por la cuota de propiedad) tras las bases ya deducidas.
    clm_adquisicion_rehabilitacion_vivienda_zonas_rurales: (h) =>
      h.basePropia.hasta(eur(1_200_000n)).hasta(h.saldoBase).porcentaje(1500n),

    // Págs. 272-274: el año del traslado y el siguiente, con la base liquidable del traslado. El
    // aviso de la AEAT para los traslados de 2024 puede leerse como un segundo control en 2025.
    clm_traslado_vivienda_habitual: (h) => {
      const cuantia = () => eur(50_000n).hasta(h.cuotaTrabajoActividades)
      const baseMenor = (base: bigint) =>
        h.rentaMenorDe(base, 2_294_600n, "bases liquidables")
      if (h.ejercicioOrigen(2024) === 2025) {
        baseMenor(h.bl)
        return cuantia()
      }
      baseMenor(h.cifraAnterior)
      return h.lecturas(
        "el art. 12 quater.1.a mira la base del año del traslado y el aviso de la AEAT puede pedir también la de 2025 (pág. 273)",
        cuantia,
        () => {
          baseMenor(h.bl)
          return cuantia()
        }
      )
    },

    // Págs. 280-281.
    clm_controles_veterinarios_perros_asistencia: (h) => {
      h.biHasta(TECHO_BI)
      return h.basePropia.porcentaje(3000n).hasta(eur(10_000n))
    },

    // Págs. 275-276 y 276-278.
    clm_inversion_acciones_participaciones_mercantiles: (h) =>
      h.basePropia.porcentaje(2000n).hasta(eur(400_000n)),
    clm_inversion_economia_social: (h) =>
      h.basePropia.porcentaje(2000n).hasta(eur(400_000n)),

    // Págs. 241-244: `unidades` son los hijos. El límite y las ayudas se aplican al conjunto.
    clm_libros_idiomas_otros_gastos_educacion: (h) => {
      const { libros, otros } = h.bases("libros", "otros")
      return conRentaDescendientes(h, (renta) => {
        h.rentaHasta(
          renta,
          h.numerosa !== undefined ? 3_000_000n : 1_250_000n,
          "BI menos mínimo por descendientes"
        )
        const porHijo =
          h.numerosa !== undefined
            ? 15_000n
            : renta <= 650_000n
              ? 10_000n
              : renta <= 1_000_000n
                ? 7_500n
                : 5_000n
        return libros
          .mas(otros.porcentaje(1500n))
          .hasta(eur(porHijo).por(h.unidades))
          .menos(h.ayudas)
      })
    },

    // Págs. 265-268: porcentaje de la cuota según la zona y la población del municipio.
    clm_residencia_zonas_rurales: (h) => {
      const [hasta2000, hasta5000] = {
        intensa: [2000n, 1500n],
        extrema: [2500n, 2000n],
        riesgo: [1500n, 1000n],
        agricola: [1500n, 0n],
      }[h.clase("intensa", "extrema", "riesgo", "agricola")] as [bigint, bigint]
      const habitantes = h.habitantes
      return h.cuota.porcentaje(
        habitantes < 2_000 ? hasta2000 : habitantes < 5_000 ? hasta5000 : 0n
      )
    },

    // Ley 8/2013, arts. 6.1 y 13: «mayores de 75 años» se lee como 75 cumplidos.
    clm_mayores_75: catalogoSi((h) => {
      h.edadDesde(75)
      h.biHasta(TECHO_BI)
    }),
    // Ley 8/2013, arts. 4 y 13.
    clm_discapacidad_contribuyente: catalogoSi((h) => {
      if (h.discapacidad._tag !== "Discapacidad65OMas")
        h.sinDerecho("discapacidad del contribuyente inferior al 65 %")
      h.biHasta(TECHO_BI)
    }),
    clm_discapacidad_ascendientes_descendientes: catalogoConBiHasta(TECHO_BI),
  },
  incompatibles: [
    {
      fichas: ALQUILERES,
      motivo:
        "Castilla-La Mancha: las cinco modalidades de arrendamiento de vivienda habitual son incompatibles entre sí (Ley 8/2013, arts. 9 a 9 quinquies y 13; Manual Renta 2025, págs. 252-260).",
    },
    {
      fichas: ["clm_familia_numerosa", "clm_arrendamiento_familias_numerosas"],
      motivo:
        "Castilla-La Mancha: familia numerosa es incompatible con arrendamiento por familias numerosas (Ley 8/2013 arts. 2, 9 ter y 13; Manual Renta 2025, págs. 239 y 255).",
    },
    {
      fichas: [
        "clm_familia_monoparental",
        "clm_arrendamiento_familias_monoparentales",
      ],
      motivo:
        "Castilla-La Mancha: familia monoparental es incompatible con arrendamiento por familias monoparentales (Ley 8/2013 arts. 2 bis, 9 quater y 13; Manual Renta 2025, págs. 240 y 257).",
    },
    {
      fichas: ["clm_discapacidad_contribuyente"],
      con: ["clm_arrendamiento_personas_discapacidad", "clm_mayores_75"],
      motivo:
        "Castilla-La Mancha: discapacidad del contribuyente es incompatible con arrendamiento por personas con discapacidad y con mayores de 75 años respecto de la misma persona (Ley 8/2013 arts. 4, 6.1, 9 quinquies y 13).",
    },
    {
      fichas: [
        "clm_intereses_primera_vivienda_menores_40",
        "clm_adquisicion_rehabilitacion_vivienda_zonas_rurales",
      ],
      motivo:
        "Castilla-La Mancha: intereses de préstamos de la primera vivienda de menores de 40 años es incompatible con adquisición o rehabilitación de vivienda habitual en zonas rurales (Ley 8/2013 art. 13.3.g, añadido por la Ley 1/2026 con efectos desde 2025; el Manual Renta 2025 no lo recoge).",
    },
    {
      fichas: ["clm_cuidado_ascendientes_mayores_75"],
      con: ["clm_discapacidad_ascendientes_descendientes"],
      motivo:
        "Castilla-La Mancha: cuidado de ascendientes de 75 años es incompatible con discapacidad de ascendientes respecto de la misma persona, que aplica la de discapacidad (Manual Renta 2025, págs. 248 y 250; Ley 8/2013, art. 13.3.e).",
      mismoHecho: siempre,
    },
    {
      fichas: [
        "clm_inversion_acciones_participaciones_mercantiles",
        "clm_inversion_economia_social",
      ],
      motivo:
        "Castilla-La Mancha: la inversión en sociedades mercantiles y en economía social son incompatibles para las mismas inversiones (Manual Renta 2025, págs. 276 y 278).",
      mismoHecho: siempre,
    },
  ],
}
