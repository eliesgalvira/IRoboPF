import { type Comunidad2025, INVERSION_VIVIENDA_ESTATAL } from "../comunidad"
import { eur } from "../cuantia"
import { catalogoSi, type Hechos } from "../hechos"

const TECHO_RURAL = 2_800_000n

/**
 * Límite de renta: `urbano` en general, 28.000 € en municipios de menos de 3.000 habitantes y
 * ninguno allí para la familia numerosa.
 */
const limiteDeRenta = (h: Hechos, urbano = 1_900_000n): void => {
  const numerosa = h.numerosa !== undefined
  if (h.municipio && numerosa) return
  if (h.municipio && h.bi > TECHO_RURAL)
    h.declarar(
      "con más de 28.000,00 € de BI en un municipio de menos de 3.000 habitantes no hay límite si el contribuyente es ascendiente separado o sin vínculo matrimonial con dos hijos por los que tiene todo el mínimo y sin derecho a anualidades por alimentos (págs. 337, 339 y 344), y el caso no lo dice"
    )
  h.biHasta(h.municipio ? TECHO_RURAL : urbano)
}

export const extremadura: Comunidad2025 = {
  reglas: {
    // Pág. 330.
    extremadura_trabajo_dependiente: catalogoSi((h) => {
      const { restoRentas } = h.caso
      const integro = h.integroTrabajo
      if (restoRentas === null)
        return h.exige("la suma del resto de rentas además del trabajo")
      h.rentaHasta(restoRentas, 30_000n, "resto de rentas")
      if (integro <= 0n) h.sinDerecho("sin rendimientos del trabajo")
      h.rentaHasta(integro, 1_200_000n, "rendimientos íntegros del trabajo")
    }),

    // Págs. 330-332: por hijo del parto múltiple que conviva.
    extremadura_partos_multiples: (h) => {
      limiteDeRenta(h)
      if (h.solicitud.unidades === undefined)
        h.exige("'unidades', los hijos del parto múltiple que conviven")
      return eur(30_000n).por(h.unidades).entre(h.titulares)
    },

    // Págs. 332-333: más de 90 días de convivencia, o desde 183.
    extremadura_acogimiento_menores: (h) =>
      h.repartida((p) =>
        eur(p.dias >= 183 ? 25_000n : p.dias > 90 ? 12_500n : 0n)
      ),

    // Págs. 333-335: el segundo importe es con una ayuda a la dependencia reconocida y aún sin
    // cobrar el 31-12.
    extremadura_cuidado_familiares_discapacidad: (h) => {
      limiteDeRenta(h)
      return eur(h.colectivo ? 22_000n : 15_000n)
        .por(h.unidades)
        .entre(h.titulares)
    },

    // Págs. 335-338: el límite es por unidad de convivencia.
    extremadura_cuidado_hijos_hasta_14: (h) => {
      limiteDeRenta(h, TECHO_RURAL)
      return h.base.porcentaje(1000n).hasta(eur(40_000n)).entre(h.titulares)
    },

    // Págs. 338-339.
    extremadura_contribuyentes_viudos: (h) => {
      limiteDeRenta(h)
      return eur(h.modalidad.conDescendientes === true ? 20_000n : 10_000n)
    },

    // Págs. 340-342: el 5 % si la vivienda está en un municipio de menos de 3.000 habitantes y se
    // adquirió o rehabilitó desde el 1-1-2015. `municipioCualificado` es la residencia.
    extremadura_vivienda_jovenes_victimas_terrorismo: (h) => {
      limiteDeRenta(h)
      if (!h.colectivo) h.menorDe(36)
      const rural = h.clase("general", "rural") === "rural"
      return h.basePropia.hasta(eur(904_000n)).porcentaje(rural ? 500n : 300n)
    },

    // Págs. 342-345: con alquiler rural solo parte del año, importe declarado.
    extremadura_arrendamiento_vivienda_habitual: (h) => {
      limiteDeRenta(h, TECHO_RURAL)
      return h.base
        .porcentaje(3000n)
        .hasta(eur(h.municipio ? 150_000n : 100_000n).entre(h.titulares))
    },

    // Págs. 345-347: el rendimiento neto reducido de los alquileres. Más de tres viviendas,
    // cualquiera que sea la cuota y dondequiera que estén, quitan el derecho.
    extremadura_arrendadores_viviendas_vacias: (h) => {
      const viviendas = h.viviendasEnTitularidad(1)
      if (viviendas > 3)
        h.sinDerecho(`${viviendas} viviendas > 3 en propiedad o usufructo`)
      return h.basePropia.hasta(eur(120_000n))
    },

    // Págs. 348-350: `saldoBaseCentimos` es lo que queda de los 180.000 € o del coste por vivienda, y
    // `diasContrato`, los días arrendada o vacía por causa no imputable.
    extremadura_rehabilitacion_viviendas_zonas_rurales_alquiler: (h) =>
      h.basePropia
        .menos(h.ayudas)
        .hasta(eur(904_000n))
        .hasta(h.saldoBase)
        .porcentaje(1500n)
        .por(h.diasContrato, h.diasPeriodo),

    // Págs. 350-351.
    extremadura_material_escolar: (h) => {
      limiteDeRenta(h)
      return eur(1_500n).por(h.unidades).entre(h.titulares)
    },

    // Págs. 351-353.
    extremadura_inversion_acciones_participaciones_mercantiles: (h) =>
      h.basePropia.porcentaje(2000n).hasta(eur(400_000n)),

    // Págs. 353-357: el saldo descuenta también las bases ya deducidas y la ganancia exenta por
    // reinversión.
    extremadura_vivienda_zonas_rurales: (h) =>
      h.basePropia
        .menos(h.ayudas)
        .hasta(eur(904_000n))
        .hasta(h.saldoBase)
        .porcentaje(1000n),

    // Págs. 357-358.
    extremadura_residencia_municipios_menos_3000: (h) => {
      h.biHasta(TECHO_RURAL)
      return h.cuota.porcentaje(1500n)
    },

    // Págs. 358-359.
    extremadura_intereses_vivienda_jovenes: (h) => {
      h.menorDe(36)
      h.biHasta(TECHO_RURAL)
      return h.basePropia.hasta(eur(100_000n)).porcentaje(2500n)
    },

    // Págs. 359-360.
    extremadura_donaciones_entidades_culturales_deportistas: (h) =>
      h.basePropia.porcentaje(2000n).hasta(eur(50_000n)),

    // Págs. 360-361: el año del traslado y los dos siguientes.
    extremadura_traslado_residencia_habitual: (h) =>
      h.cuota.porcentaje(h.edad < 36 ? 7500n : 5000n),

    // Pág. 362: los dos tipos medios, estatal y autonómico.
    extremadura_ayudas_subvenciones_ela: (h) => h.ayudaPorTiposMedios,
  },
  incompatibles: [
    {
      fichas: [
        "extremadura_trabajo_dependiente",
        "extremadura_contribuyentes_viudos",
      ],
      motivo:
        "Extremadura: trabajo dependiente y contribuyentes viudos son incompatibles para el contribuyente en estado de viudedad (Manual Renta 2025, págs. 329 y 338).",
    },
    {
      fichas: ["extremadura_vivienda_zonas_rurales"],
      con: [
        "extremadura_intereses_vivienda_jovenes",
        "extremadura_vivienda_jovenes_victimas_terrorismo",
      ],
      motivo:
        "Extremadura: la adquisición o rehabilitación de la vivienda habitual en zonas rurales es incompatible, para un mismo contribuyente, con la de jóvenes y víctimas del terrorismo y con los intereses de financiación ajena para jóvenes (Manual Renta 2025, págs. 342, 357 y 359).",
    },
    {
      fichas: ["extremadura_arrendamiento_vivienda_habitual"],
      con: [
        INVERSION_VIVIENDA_ESTATAL,
        "extremadura_vivienda_jovenes_victimas_terrorismo",
        "extremadura_vivienda_zonas_rurales",
        "extremadura_intereses_vivienda_jovenes",
      ],
      motivo:
        "Extremadura: quien aplica el arrendamiento de vivienda habitual no puede tener derecho en el mismo año a deducción alguna por inversión en vivienda habitual (Manual Renta 2025, pág. 344).",
    },
  ],
}
