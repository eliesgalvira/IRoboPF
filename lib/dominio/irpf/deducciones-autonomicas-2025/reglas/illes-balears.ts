import {
  type Comunidad2025,
  INVERSION_VIVIENDA_ESTATAL,
  siempre,
} from "../comunidad"
import { type Cuantia, eur } from "../cuantia"
import { alguna, catalogoConBiHasta, type Hechos, sinAyuda } from "../hechos"

const ESCALA_POR_ORDEN = [80_000n, 100_000n, 120_000n, 140_000n] as const

/**
 * Límite de BI ampliado: 33.000 €, 39.600 € con familia numerosa general o monoparental de dos o
 * más hijos y 42.900 € con especial, categoría que no lo mejoraba antes de `desde`.
 */
const biDeFamilia = (h: Hechos, desde: string, pagina: string): void => {
  const techo =
    h.numerosa === undefined
      ? 3_300_000n
      : h.numerosa === "especial" && !h.devengoAntesDe(desde)
        ? 4_290_000n
        : 3_960_000n
  if (h.bi > techo && h.bi <= 3_960_000n && h.colectivo)
    h.declarar(
      `el límite de BI es de 39.600,00 € si el colectivo es una familia monoparental con dos o más hijos (${pagina}), y el caso no lo dice`
    )
  h.biHasta(techo)
}

const familiaAmpliada = (h: Hechos): boolean =>
  alguna(h.numerosa !== undefined, h.colectivo)

/**
 * Mecenazgo (págs. 147-149): las donaciones y los convenios van en `baseCentimos`; una cesión o
 * comodato de menos de un año, en una partida 'cesion_corta' con el valor del bien y los días, que
 * prorratean la base (4 % del valor) y el límite.
 */
const mecenazgo = (h: Hechos, tipo: bigint, limite: bigint): Cuantia => {
  h.sinReparto("'baseCentimos' es la parte que corresponde al contribuyente")
  if (h.solicitud.partidas === undefined)
    return h.base.porcentaje(tipo).hasta(eur(limite))
  const { cesion_corta: cesiones } = h.partidas("cesion_corta")
  const [cesion] = cesiones
  if (cesiones.length > 1 || h.solicitud.baseCentimos !== undefined)
    h.declarar(
      "con cesiones cortas y otras aportaciones a la vez, cada una tiene su límite prorrateado y el conjunto es único (págs. 147-148)"
    )
  const conDias = (delPeriodo: bigint) => () =>
    cesion!.base
      .porcentaje(400n)
      .por(cesion!.dias, delPeriodo)
      .porcentaje(tipo)
      .hasta(eur(limite).por(cesion!.dias, 365n))
  return h.lecturas(
    "con devengo anticipado el Manual prorratea la base de la cesión sobre 365 días y la ayuda del modelo 100, sobre los del período (pág. 148)",
    conDias(365n),
    conDias(h.diasPeriodo)
  )
}

export const illesBalears: Comunidad2025 = {
  reglas: {
    // Págs. 132-134.
    balears_arrendamiento_vivienda_habitual: (h) => {
      biDeFamilia(h, "2025-07-25", "pág. 134")
      return familiaAmpliada(h)
        ? h.base.porcentaje(2000n).hasta(eur(65_000n))
        : h.base.porcentaje(1500n).hasta(eur(53_000n))
    },

    // Págs. 135-137: 350 € si el contribuyente tiene menos de 30 años, discapacidad, familia
    // numerosa u otro supuesto cualificado. Entre padres convivientes se reparte el gasto, y el
    // Manual dice a la vez que el límite se prorratea y que no.
    balears_libros_texto: (h) => {
      const personas = h.personas
      biDeFamilia(h, "2025-07-25", "pág. 137")
      const elevado = alguna(h.con33, familiaAmpliada(h)) || h.edad < 30
      const limite = eur(elevado ? 35_000n : 22_000n)
      if (personas.some((p) => p.titulares > 1n && p.gasto.compara(limite) > 0))
        h.declarar(
          "con padres convivientes y un gasto por hijo mayor que el límite, el Manual dice a la vez que el límite se prorratea y que no (págs. 136-137)"
        )
      return h.repartida((p) => p.gasto.hasta(limite))
    },

    // Págs. 151-152: por el contribuyente y cada miembro de su unidad familiar residente en las
    // islas; la psíquica desde el 33 % se iguala al 65 %. Sin reparto.
    balears_declarantes_discapacidad_o_descendientes_discapacidad: (h) => {
      const personas = h.personas
      h.biHasta(3_300_000n)
      if (personas.some((p) => !p.con33))
        h.exige("en cada persona una 'discapacidad' de al menos el 33 %")
      return h.porPersona((p) => eur(p.con65 || p.psiquica ? 16_500n : 8_800n))
    },

    // Págs. 157-159: la monoparental de dos o más hijos ('colectivoCualificado') tiene el límite de
    // renta de la numerosa.
    balears_adopcion: sinAyuda(
      "ayuda de la comunidad autónoma por nacimiento",
      (h) => {
        h.biHasta(familiaAmpliada(h) ? 3_960_000n : 3_300_000n)
        return h.repartida((p) => p.porOrden(ESCALA_POR_ORDEN))
      }
    ),

    // Págs. 154-157: la mitad por encima del límite de renta, y cada progenitor la mitad aunque el
    // otro no tenga derecho.
    balears_nacimiento: sinAyuda(
      "ayuda de la comunidad autónoma por nacimiento",
      (h) => {
        const titulares = h.personas.map((p) => p.titulares)
        titulares.forEach((t) => h.progenitores(t))
        if (titulares.includes(2n) && h.devengoAntesDe("2025-07-25"))
          h.declarar(
            "con devengo anterior al 25-7-2025 la mitad solo se aplica si los dos progenitores tienen derecho (pág. 155)"
          )
        const techo = familiaAmpliada(h) ? 6_336_000n : 5_280_000n
        return h
          .repartida((p) => p.porOrden(ESCALA_POR_ORDEN))
          .entre(h.bi > techo ? 2n : 1n)
      }
    ),

    // Págs. 152-154: gastos de menores de seis años. 50 % hasta 900 € con menos de 36 años, con
    // discapacidad o en otro supuesto cualificado. El límite cuenta los días en que hay algún menor
    // con derecho, sin pasar del anual, y entre los dos progenitores se reparte solo el límite.
    balears_conciliacion_menores_6: (h) => {
      biDeFamilia(h, "2025-07-11", "pág. 154")
      const elevado = alguna(h.con33, familiaAmpliada(h)) || h.edad < 36
      const dias = h.personas.reduce((s, p) => s + p.dias, 0n)
      return h.base.porcentaje(elevado ? 5000n : 4000n).hasta(
        eur(elevado ? 90_000n : 66_000n)
          .por(dias < 365n ? dias : 365n, 365n)
          .entre(h.titulares)
      )
    },

    // Págs. 145-146.
    balears_donaciones_investigacion_desarrollo_innovacion: (h) =>
      h.basePropia.porcentaje(2500n).hasta(h.cuota.porcentaje(1500n)),

    // Págs. 147-149: el 25 % es el de los proyectos culturales propios de la Administración
    // autonómica y no tiene límite de renta.
    balears_mecenazgo_cultural_cientifico_tecnologico: (h) => {
      if (h.colectivo) return mecenazgo(h, 2500n, 120_000n)
      h.biHasta(3_300_000n)
      return mecenazgo(h, 1500n, 66_000n)
    },

    // Pág. 149.
    balears_mecenazgo_deportivo: (h) => {
      h.biHasta(3_300_000n)
      return mecenazgo(h, 1500n, 66_000n)
    },

    // Págs. 141-143: 1.800 € si alguna vivienda se arrienda a la Administración balear.
    balears_arrendador_vivienda_permanente_otros_gastos: (h) => {
      h.biHasta(5_280_000n)
      return h.basePropia
        .porcentaje(5000n)
        .hasta(eur(h.colectivo ? 180_000n : 150_000n))
    },

    // Págs. 140-141.
    balears_arrendador_vivienda_permanente_primas_seguro: (h) => {
      h.biHasta(5_280_000n)
      return h.basePropia.porcentaje(7500n).hasta(eur(44_000n))
    },

    // Págs. 143-144.
    balears_arrendamiento_traslado_laboral: (h) => {
      h.biHasta(3_300_000n)
      return h.basePropia.porcentaje(1500n).hasta(eur(44_000n))
    },

    // Págs. 130-132.
    balears_mejora_sostenibilidad_vivienda: (h) => {
      h.biHasta(3_300_000n)
      return h.basePropia.hasta(eur(1_000_000n)).porcentaje(5000n)
    },

    // Págs. 144-145: gastos proporcionales al tiempo de ocupación o suspensión.
    balears_vivienda_ocupada_ilegalmente_suspension_lanzamiento: (h) => {
      if (h.devengoAntesDe("2025-07-25"))
        h.sinDerecho("devengo anterior al 25-07-2025")
      h.biHasta(3_300_000n)
      return h.basePropia.porcentaje(4000n).hasta(eur(50_000n))
    },

    // Pág. 151.
    balears_entidades_tercer_sector: (h) =>
      h.basePropia.hasta(eur(16_500n)).porcentaje(2500n),

    // Págs. 164-165: un devengo anterior al 31-12 es el del fallecimiento, que excluye.
    balears_fomento_autoocupacion: (h) => {
      h.biHasta(3_300_000n)
      if (h.devengoAntesDe("2025-12-31"))
        h.sinDerecho("fallecimiento en el año del alta")
      return eur(100_000n)
    },

    // Págs. 150-151: el art. 5 quater.3 la hace incompatible con la del art. 5 bis sin matiz; se
    // sigue al Manual, que lo limita a las mismas cantidades.
    balears_fomento_lengua_catalana: (h) =>
      h.basePropia.porcentaje(1500n).hasta(h.cuota.porcentaje(1000n)),

    // Págs. 139-140.
    balears_estudios_superiores_fuera_isla: (h) => {
      h.biHasta(3_300_000n)
      return eur(180_000n)
        .por(h.unidades)
        .entre(h.titulares)
        .hasta(h.cuota.porcentaje(5000n))
    },

    // Págs. 165-166.
    balears_plazas_dificil_cobertura: (h) => {
      h.biHasta(5_280_000n)
      if (h.colectivo)
        h.declarar(
          "el límite de policía nacional y guardia civil se pondera por los días de destino en cada isla (pág. 166)"
        )
      return h.basePropia
        .porcentaje(4000n)
        .hasta(eur(h.bi <= 3_300_000n ? 200_000n : 100_000n))
    },

    // Págs. 137-138: el límite de 110 € por hijo se aplica al conjunto. El reparto remite a los
    // libros de texto, donde el Manual dice a la vez que el límite se prorratea y que no.
    balears_idiomas_extraescolares: (h) => {
      const limite = eur(11_000n).por(h.unidades)
      h.biHasta(3_300_000n)
      const bruto = h.base.porcentaje(1500n)
      if (h.titulares > 1n && bruto.compara(limite) > 0)
        h.declarar(
          "con padres convivientes y el 15 % del gasto por encima del límite, el Manual remite a los libros de texto, donde dice a la vez que el límite se prorratea y que no (págs. 136-138)"
        )
      return bruto.hasta(limite).entre(h.titulares)
    },

    // Págs. 160-161: el límite es conjunto para quienes aplican el mínimo por el mismo afectado.
    balears_gastos_ela: (h) => {
      h.biHasta(5_280_000n)
      if (h.titulares > 1n || h.unidades > 1n)
        h.declarar(
          "el límite de 3.500 € es conjunto para quienes aplican el mínimo por el mismo afectado, y la norma no fija ni el reparto ni si hay uno por afectado (pág. 161)"
        )
      return h.base.hasta(eur(350_000n))
    },

    // Págs. 161-164: 50 % hasta 12.000 € en las participadas por universidades o centros de
    // investigación, y 12.000 € para las dos clases juntas. Las inversiones de 2023 y 2024, que
    // comparten el máximo ordinario, van por importe declarado.
    balears_inversion_entidades_nuevas_reciente_creacion: (h) => {
      const { ordinaria, cualificada } = h.basesPorClase
      return ordinaria
        .porcentaje(3000n)
        .hasta(eur(600_000n))
        .mas(cualificada.porcentaje(5000n))
        .hasta(eur(1_200_000n))
    },

    balears_gastos_mayores_65_discapacidad: catalogoConBiHasta(3_300_000n),
  },
  incompatibles: [
    {
      fichas: ["balears_arrendamiento_vivienda_habitual"],
      con: [INVERSION_VIVIENDA_ESTATAL],
      motivo:
        "Illes Balears: el arrendamiento de la vivienda habitual exige no tener derecho en el mismo período a ninguna deducción por inversión en vivienda habitual (Manual Renta 2025, pág. 134).",
    },
    {
      fichas: [
        "balears_conciliacion_menores_6",
        "balears_gastos_mayores_65_discapacidad",
      ],
      motivo:
        "Illes Balears: los gastos de conciliación por menores de seis años y los relativos a mayores de 65 años o personas con discapacidad son incompatibles (Manual Renta 2025, págs. 154 y 160).",
    },
    {
      fichas: [
        "balears_mecenazgo_cultural_cientifico_tecnologico",
        "balears_fomento_lengua_catalana",
      ],
      motivo:
        "Illes Balears: el mecenazgo cultural, científico y tecnológico y el fomento de la lengua catalana son incompatibles por las mismas cantidades (Manual Renta 2025, págs. 149 y 151).",
      mismoHecho: siempre,
    },
  ],
}
