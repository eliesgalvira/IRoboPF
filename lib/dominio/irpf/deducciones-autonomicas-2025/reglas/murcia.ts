import {
  type Comunidad2025,
  INVERSION_VIVIENDA_ESTATAL,
  siempre,
} from "../comunidad"
import { type Cuantia, eur } from "../cuantia"
import {
  alguna,
  catalogoConBiHasta,
  type Hechos,
  type Regla2025,
} from "../hechos"

const JOVENES = "murcia_vivienda_jovenes_hasta_40"
const NUMEROSAS = "murcia_nueva_vivienda_o_ampliacion_familias_numerosas"

const TRANSITORIA = "murcia_regimen_transitorio_inversion_vivienda_habitual"

const AHORRO_MAXIMO = 180_000n

/** Porcentaje según la BI: hasta 34.999,99 €, 44.999,99 € y 59.999,99 €; sin derecho desde 60.000 €. */
const segunBi = (
  h: Hechos,
  [bajo, medio, alto]: readonly [bigint, bigint, bigint]
): bigint => {
  h.rentaMenorDe(h.bi, 6_000_000n, "BI")
  return h.bi < 3_500_000n ? bajo : h.bi < 4_500_000n ? medio : alto
}

/** El 50 % de la parte del donativo que no usó la deducción estatal (págs. 441-444). */
const donativo: Regla2025 = (h) => {
  const base = h.basePropia
  const { baseEstatalMismaDonacionCentimos: estatal } = h.solicitud
  if (estatal === undefined)
    return h.declarar(
      "falta 'baseEstatalMismaDonacionCentimos', la parte de este donativo que ya dio deducción estatal (0 si ninguna), que se resta antes del 50 % (págs. 441-444)"
    )
  const usada = h.importe("baseEstatalMismaDonacionCentimos", estatal)
  if (usada.compara(base) > 0)
    h.exige("que 'baseEstatalMismaDonacionCentimos' no pase de 'baseCentimos'")
  return base.menos(usada).porcentaje(5000n)
}

/** Págs. 439-441. */
const viviendaJovenes: Regla2025 = (h) => {
  h.edadHasta(40)
  h.rentaMenorDe(h.bi, 4_000_000n, "BI")
  h.rentaHasta(h.caso.biAhorro, AHORRO_MAXIMO, "BI del ahorro")
  return h.basePropia
    .hasta(h.baseEstatalViviendaDisponible)
    .porcentaje(500n)
    .hasta(eur(30_000n))
}

/** Porcentaje de lo pagado con un límite por declaración. */
const hastaLimite =
  (tipo: bigint, tope: bigint): Regla2025 =>
  (h) =>
    h.basePropia.porcentaje(tipo).hasta(eur(tope))

export const murcia: Comunidad2025 = {
  reglas: {
    [JOVENES]: viviendaJovenes,

    // Págs. 479-480: quien dedujo entre 2001 y 2012 aplica la de jóvenes; quien dedujo entre 1998 y
    // 2000, el 2 % o el 3 %. La Ley 9/1999, art. 1.Uno, limitaba además esa deducción a 41.000 pesetas
    // (246,42 €): por encima, importe declarado.
    [TRANSITORIA]: (h) => {
      if (h.clase("1998_2000", "2001_2012") === "2001_2012")
        return viviendaJovenes(h)
      const reducida =
        h.caso.biGeneral - h.minimoEstatal < 2_420_000n &&
        h.caso.biAhorro <= AHORRO_MAXIMO
      const cuantia: Cuantia = h.basePropia
        .hasta(h.baseEstatalViviendaDisponible)
        .porcentaje(reducida ? 300n : 200n)
      return cuantia.compara(eur(24_642n)) > 0
        ? h.declarar(
            "la Ley 9/1999, art. 1.Uno, limitaba la deducción a 41.000 pesetas (246,42 €) y el Manual no dice si el límite sigue vigente (pág. 480)"
          )
        : cuantia
    },

    murcia_donativos_patrimonio_cultural_actividades: donativo,
    murcia_donativos_investigacion_biosanitaria: donativo,

    // Págs. 444-446: el valor contable del bien o, en su defecto, el del Impuesto sobre el
    // Patrimonio, sin pasar del de mercado.
    murcia_donaciones_bienes_patrimonio_cultural: (h) =>
      h.basePropia.porcentaje(1500n),

    // Págs. 446-448.
    murcia_gastos_guarderia: catalogoConBiHasta(3_000_000n),

    // Págs. 448-449.
    murcia_dispositivos_ahorro_agua: (h) =>
      h.basePropia.hasta(eur(30_000n)).porcentaje(2000n),

    // Págs. 449-451: con varios pagadores, importe y límite en proporción a lo que invierte cada uno.
    murcia_instalaciones_recursos_energeticos_renovables: (h) =>
      h.basePropia
        .menos(h.ayudas)
        .porcentaje(segunBi(h, [5000n, 3750n, 2500n]))
        .hasta(h.partePagada(eur(700_000n))),

    // Págs. 451-455 y 477-478.
    murcia_inversion_entidades_nuevas_reciente_creacion: hastaLimite(
      2000n,
      400_000n
    ),
    murcia_inversion_mab: hastaLimite(2000n, 1_000_000n),
    murcia_inversion_economia_social: hastaLimite(2000n, 400_000n),

    // Págs. 455-456: 120 € por descendiente menos sus ayudas.
    murcia_material_escolar_libros_texto: (h) => {
      h.biHasta(h.numerosa === undefined ? 2_000_000n : 3_300_000n)
      return h.repartida((p) => eur(12_000n).menos(p.ayudas))
    },

    // Págs. 456-457.
    murcia_nacimiento_adopcion: (h) => {
      h.biHasta(3_000_000n)
      return h.repartida((p) => p.porOrden([10_000n, 20_000n, 30_000n]))
    },

    // Pág. 457.
    murcia_contribuyentes_discapacidad: (h) => {
      if (h.discapacidad._tag === "SinDiscapacidad")
        h.sinDerecho("contribuyente sin discapacidad >= 33 %")
      h.biHasta(4_000_000n)
      return eur(15_000n)
    },

    // Págs. 457-460: las cuotas por descendientes menores de 12 años. Las de ascendientes son otra
    // bolsa con otro límite y van por importe declarado.
    murcia_conciliacion: (h) => {
      const { bi } = h.unidadFamiliar(
        "el límite de 34.000,00 € suma las bases imponibles de los dos progenitores convivientes"
      )
      h.rentaHasta(bi, 3_400_000n, "BI de los progenitores")
      return h.basePropia.porcentaje(2000n).hasta(eur(40_000n))
    },

    // Págs. 460-461: sin límite de renta.
    murcia_acogimiento_mayores_65_discapacidad: (h) =>
      h.porAcogidoMasDe(183, [60_000n]),

    // Págs. 461-462: 40 años o menos, familia numerosa o discapacidad del 65 %.
    murcia_arrendamiento_vivienda_habitual: (h) => {
      if (
        !alguna(h.con65, h.numerosa !== undefined, h.colectivo) &&
        h.edad > 40
      )
        h.sinDerecho(
          `edad (${h.edad}) > 40 años sin familia numerosa ni discapacidad >= 65 %`
        )
      h.rentaHasta(h.caso.biAhorro, AHORRO_MAXIMO, "BI del ahorro")
      h.rentaMenorDe(
        h.caso.biGeneral - h.minimoEstatal,
        4_000_000n,
        "BI general menos mínimo"
      )
      return h.catalogo(h.base.menos(h.ayudas))
    },

    // Págs. 463-464: `dias` son los trabajados. El art. 1.Catorce.4 solo prorratea por hijo y el
    // Manual, también por persona dependiente.
    murcia_mujeres_trabajadoras: (h) => {
      h.biHasta(2_000_000n)
      h.sinReparto("corresponde solo a la mujer trabajadora")
      return h.porPersona((p) => {
        const trabajado = (c: Cuantia) => c.por(p.dias, h.diasPeriodo)
        if (p.clase("hijo", "dependiente") === "hijo")
          return p.edad < 18
            ? trabajado(p.porOrden([30_000n, 35_000n, 40_000n]))
            : eur(0n)
        return h.lecturas(
          "la persona dependiente se prorratea por los días trabajados según el Manual (pág. 464) y no según el art. 1.Catorce.4",
          () => trabajado(eur(40_000n)),
          () => eur(40_000n)
        )
      })
    },

    // Págs. 464-465: hasta quince años desde el ejercicio de la adquisición.
    [NUMEROSAS]: (h) => {
      const especial = h.categoriaNumerosa === "especial"
      h.ejercicioOrigen(2011)
      return h.basePropia
        .hasta(eur(500_000n))
        .porcentaje(especial ? 1500n : 1000n)
    },

    // Págs. 466-467: `baseCentimos` son las anualidades por alimentos exentas de los hijos.
    murcia_familia_monoparental: (h) => {
      h.sinReparto("en la familia monoparental hay un solo contribuyente")
      h.rentaHasta(
        h.bi + h.base.redondeada,
        3_524_000n,
        "BI más anualidades exentas"
      )
      return eur(30_300n)
    },

    // Pág. 467: no se minora por ayudas.
    murcia_ensenanza_idiomas: (h) => {
      h.rentaMenorDe(h.bi, 2_500_000n, "BI")
      return h.repartida((p) => p.gasto.porcentaje(1500n).hasta(eur(30_000n)))
    },

    // Págs. 468-469: lo que paga el contribuyente; el límite se reparte entre quienes tienen derecho.
    murcia_acceso_internet: (h) =>
      h.base.porcentaje(3000n).hasta(eur(30_000n).entre(h.titulares)),

    // Págs. 469-472: un vehículo por contribuyente. La base máxima, el importe y el límite de cada
    // vehículo se reparten entre sus titulares.
    murcia_vehiculos_electricos: (h) => {
      const baseMaxima = {
        turismo: 4_500_000n,
        bev_8_9_plazas: 5_300_000n,
        motocicleta: 1_000_000n,
        ciclomotor: 300_000n,
      }[h.clase("turismo", "bev_8_9_plazas", "motocicleta", "ciclomotor")]
      return h.base
        .menos(h.ayudas)
        .hasta(eur(baseMaxima))
        .porcentaje(segunBi(h, [3000n, 2250n, 1500n]))
        .hasta(eur(700_000n))
        .entre(h.titulares)
    },

    // Págs. 472-474: el límite es por infraestructura y contribuyente. Las ayudas del «Programa de
    // incentivos 2» del Real Decreto 266/2021 no minoran la base.
    murcia_recarga_vehiculos_electricos: (h) =>
      h.basePropia.menos(h.ayudas).hasta(eur(400_000n)),

    // Págs. 474-475.
    murcia_cristales_lentes_soluciones_limpieza: hastaLimite(3000n, 10_000n),

    // Págs. 475-476: «mayor de 65 años» se lee como 65 cumplidos.
    murcia_deporte_actividades_saludables: (h) => {
      const tipo = h.edad >= 65 ? 10_000n : 3000n
      h.biHasta(2_500_000n)
      return h.basePropia.porcentaje(tipo).hasta(eur(15_000n))
    },

    // Págs. 476-477: por declaración.
    murcia_enfermedades_raras: (h) => h.basePropia.hasta(eur(30_000n)),

    // Págs. 478-479.
    murcia_gastos_veterinarios: catalogoConBiHasta(2_500_000n),
  },
  incompatibles: [
    {
      fichas: ["murcia_arrendamiento_vivienda_habitual"],
      con: [INVERSION_VIVIENDA_ESTATAL, JOVENES, NUMEROSAS, TRANSITORIA],
      motivo:
        "Región de Murcia: el arrendamiento de vivienda habitual exige no tener derecho a deducción alguna por inversión en vivienda habitual en el mismo período (Manual Renta 2025, pág. 462).",
    },
    {
      fichas: [JOVENES, NUMEROSAS],
      motivo:
        "Región de Murcia: la inversión en vivienda habitual por jóvenes y por familias numerosas son incompatibles sobre una misma vivienda (Manual Renta 2025, págs. 441 y 465).",
      mismoHecho: siempre,
    },
    {
      fichas: [
        "murcia_inversion_entidades_nuevas_reciente_creacion",
        "murcia_inversion_mab",
        "murcia_inversion_economia_social",
      ],
      motivo:
        "Región de Murcia: las deducciones por inversión en entidades nuevas, en el mercado alternativo bursátil y en economía social son incompatibles para las mismas inversiones (Manual Renta 2025, págs. 453, 454 y 478).",
      mismoHecho: siempre,
    },
  ],
}
