import { type Comunidad2025, siempre } from "../comunidad"
import { eur } from "../cuantia"
import { catalogoSi, type Hechos, type Regla2025 } from "../hechos"

const TECHO_ACOGIMIENTO = 2_641_422n

/** Bases imponibles de toda la unidad familiar, hasta 30.930 € por miembro. */
const rentaFamiliar = (h: Hechos): void => {
  const { miembros, bi } = h.unidadFamiliar(
    "el límite de renta suma las bases imponibles de toda la unidad familiar"
  )
  h.rentaHasta(bi, 3_093_000n * miembros, "BI de la unidad familiar")
}

/**
 * El 10 % del precio en diez partes iguales (págs. 417-419 y 427-430): `baseCentimos` es el precio
 * propio de lo comprado o invertido en los diez ejercicios que siguen vivos.
 */
const decimaParte = (h: Hechos) => {
  rentaFamiliar(h)
  return h.basePropia.porcentaje(1000n).entre(10n).hasta(eur(154_650n))
}

/**
 * Doble límite de las págs. 404 y 409: el del contribuyente y 61.860 € para toda su unidad familiar.
 * Quien no forma unidad familiar la da con un miembro y 0 € de los demás.
 */
const dobleLimite = (h: Hechos, propio: bigint): void => {
  h.biHasta(propio)
  const { bi } = h.unidadFamiliar(
    "además del límite propio hay uno de 61.860,00 € para las bases imponibles de toda la unidad familiar"
  )
  h.rentaHasta(bi, 6_186_000n, "BI de la unidad familiar")
}

const COMPRA = {
  despoblacion: "madrid_vivienda_municipios_despoblacion",
  hijos: "madrid_vivienda_nacimiento_adopcion_hijos",
}

const NUEVOS_RESIDENTES = "madrid_inversiones_nuevos_contribuyentes_extranjero"

/** Porcentaje y límite de la inversión ordinaria o de la que marca `colectivoCualificado`. */
const inversion =
  (
    ordinaria: readonly [bigint, bigint],
    cualificada: readonly [bigint, bigint]
  ): Regla2025 =>
  (h) => {
    const [tipo, tope] = h.colectivo ? cualificada : ordinaria
    return h.basePropia.porcentaje(tipo).hasta(eur(tope))
  }

export const madrid: Comunidad2025 = {
  reglas: {
    // Págs. 403-404: el año del nacimiento y los dos siguientes; el del parto o la adopción múltiple,
    // el doble por cada hijo.
    madrid_nacimiento_adopcion_hijos: (h) => {
      const hijos = h.unidadesOCero(1n)
      h.progenitores()
      const multiple = h.partoMultiple(hijos)
      const conAnio = multiple || h.solicitud.ejercicioOrigen !== undefined
      const primerAnio = conAnio && h.ejercicioOrigen(2023) === 2025
      dobleLimite(h, 3_093_000n)
      return eur(72_170n)
        .por(hijos)
        .por(multiple && primerAnio ? 2n : 1n)
        .entre(h.titulares)
    },

    // Pág. 405: con dos adoptantes el importe se multiplica por 1,5 y cada uno aplica la mitad.
    madrid_adopcion_internacional: (h) => {
      h.progenitores()
      const total = eur(72_170n).por(h.unidades)
      return h.titulares === 2n ? total.por(3n, 2n).entre(2n) : total
    },

    // Págs. 405-406 y 407-408.
    madrid_acogimiento_familiar_menores: (h) => {
      h.biHasta(TECHO_ACOGIMIENTO)
      return h.porAcogidoMasDe(183, [61_860n, 77_325n, 92_790n])
    },
    madrid_acogimiento_mayores_65_discapacidad: (h) => {
      h.biHasta(TECHO_ACOGIMIENTO)
      return h.porAcogidoMasDe(183, [154_650n])
    },

    // DL 1/2010, art. 8: menores de 40 años; el alquiler de cada titular tiene que superar el 20 % de
    // sus bases imponibles (pág. 408).
    madrid_arrendamiento_vivienda_habitual: catalogoSi((h) => {
      h.menorDe(40)
      dobleLimite(h, TECHO_ACOGIMIENTO)
      const alquiler = h.base.entre(h.titulares)
      if (alquiler.compara(eur(h.bi).porcentaje(2000n)) <= 0)
        h.sinDerecho(`alquiler (${alquiler.texto}) <= 20 % de la BI`)
    }),

    // Págs. 410-411.
    madrid_gastos_arrendamiento_viviendas: (h) =>
      h.basePropia.porcentaje(1000n).hasta(eur(15_465n)),

    // Págs. 411-413: el máximo de cinco cuenta la habitual y los excluidos de la deducción.
    madrid_arrendamiento_viviendas_vacias: (h) =>
      h.porViviendaVacia(100_000n, 5),

    // Pág. 413.
    madrid_donativos_fundaciones_clubes_deportivos: (h) =>
      h.basePropia.hasta(h.porcentajeDeBases(1000n)).porcentaje(1500n),

    // Págs. 413-415: `baseCentimos` es la suma de los excesos de cada mes sobre los intereses con el
    // euríbor de diciembre de 2022, sin restar los meses en que no lo hay.
    madrid_incremento_costes_financiacion_vivienda: (h) => {
      rentaFamiliar(h)
      h.rentaHasta(h.valorBien, 39_000_000n, "precio de la vivienda")
      return h.basePropia.porcentaje(2500n).hasta(eur(30_000n))
    },

    // Págs. 415-417: el año del traslado y el siguiente. La edad se mira al devengo del año del
    // traslado, así que con 35 pudo trasladarse en 2024 con 34.
    madrid_cambio_residencia_municipio_despoblacion: (h) => {
      h.edadHasta(35)
      if (h.edad === 35) {
        if (h.modalidad.unidadFamiliar !== undefined) rentaFamiliar(h)
        h.declarar(
          "con 35 años al devengo solo hay derecho si el traslado fue en 2024 con menos de 35 (pág. 415)"
        )
      }
      rentaFamiliar(h)
      return eur(100_000n)
    },

    // Págs. 417-419: menor de 35 años en el ejercicio de la compra.
    [COMPRA.despoblacion]: (h) => {
      const edadEntonces = h.edad - (2025 - h.ejercicioOrigen(2024))
      if (edadEntonces >= 35)
        h.sinDerecho(
          `edad en el ejercicio de la compra (${edadEntonces}) >= 35 años`
        )
      if (edadEntonces === 34 && h.edad > 34 && h.devengoAntesDe("2025-12-31"))
        h.declarar(
          "con devengo anterior al 31-12 el contribuyente pudo cumplir 35 años ya en 2024 (pág. 418)"
        )
      return decimaParte(h)
    },

    // Págs. 419-422: por hijo, el 15 % de la escolaridad y los idiomas y el 5 % del vestuario, con un
    // límite que depende de los gastos que tenga.
    madrid_gastos_educativos: (h) => {
      rentaFamiliar(h)
      return h.repartida((p) => {
        const g = p.bases(
          "primer_ciclo_infantil",
          "escolaridad",
          "idiomas",
          "vestuario"
        )
        const nada = eur(0n)
        const tope =
          g.primer_ciclo_infantil.compara(nada) > 0
            ? 103_100n
            : g.escolaridad.compara(nada) > 0
              ? 92_790n
              : 41_240n
        return g.primer_ciclo_infantil
          .mas(g.escolaridad)
          .mas(g.idiomas)
          .porcentaje(1500n)
          .mas(g.vestuario.porcentaje(500n))
          .hasta(eur(tope))
      })
    },

    // Págs. 422-424: el segundo par es con familia numerosa.
    madrid_cuidado_hijos_mayores_dependientes_discapacidad: (h) => {
      rentaFamiliar(h)
      return h.numerosa === undefined
        ? h.basePropia.porcentaje(2500n).hasta(eur(46_395n))
        : h.basePropia.porcentaje(4000n).hasta(eur(61_860n))
    },

    // Pág. 425: intereses pagados hasta el mes anterior a cumplir 30 años.
    madrid_intereses_vivienda_jovenes_menores_30: (h) => {
      h.edadHasta(30)
      if (h.edad === 30 && h.devengoAntesDe("2025-12-31"))
        h.declarar(
          "con devengo anterior al 31-12 y 30 años, el contribuyente puede haberlos cumplido el año anterior (pág. 425)"
        )
      return h.basePropia.porcentaje(2500n).hasta(eur(103_100n))
    },

    // Págs. 425-427: sin límite.
    madrid_intereses_estudios_grado_master_doctorado: (h) => h.basePropia,

    // Págs. 427-430: compra desde 2023, en los tres años siguientes al nacimiento o adopción.
    [COMPRA.hijos]: decimaParte,

    // Págs. 430-431: el año en que surte efectos la condición (desde 2023) y los dos siguientes.
    madrid_condicion_familia_numerosa: (h) => {
      const especial = h.categoriaNumerosa === "especial"
      rentaFamiliar(h)
      return especial
        ? h.cuota.hasta(eur(1_237_200n))
        : h.cuota.porcentaje(5000n).hasta(eur(618_600n))
    },

    // Págs. 431-432: `unidadFamiliar` reúne aquí a quienes tienen el mínimo por los mismos
    // descendientes y a estos. Solo la de nuevos contribuyentes se aplica después.
    madrid_familias_dos_descendientes_ingresos_reducidos: (h) => {
      const { bi } = h.unidadFamiliar(
        "el límite de 24.744,00 € suma las bases imponibles de los descendientes y de todos los que tienen el mínimo por ellos"
      )
      h.rentaHasta(bi, 2_474_400n, "BI familiar")
      return h.cuotaRestante([NUEVOS_RESIDENTES]).porcentaje(1000n)
    },

    // Págs. 432-434: la segunda clase son las sociedades laborales o cooperativas y las creadas o
    // participadas por universidades o centros de investigación.
    madrid_inversion_entidades_nuevas_reciente_creacion: inversion(
      [4000n, 927_900n],
      [5000n, 1_237_200n]
    ),

    // Págs. 434-435.
    madrid_autoempleo_jovenes_menores_35: (h) => {
      h.menorDe(35)
      return eur(103_100n)
    },

    // Págs. 435-436.
    madrid_inversiones_mercado_alternativo_bursatil: (h) =>
      h.basePropia.porcentaje(2000n).hasta(eur(1_031_000n)),

    // Págs. 436-438: valor de adquisición con gastos y tributos, sin máximo.
    [NUEVOS_RESIDENTES]: (h) => h.basePropia.porcentaje(2000n),
  },
  incompatibles: [
    {
      fichas: [
        "madrid_incremento_costes_financiacion_vivienda",
        "madrid_intereses_vivienda_jovenes_menores_30",
      ],
      motivo:
        "Madrid: incremento de costes de financiación ajena de vivienda habitual es incompatible con intereses de préstamos para jóvenes menores de 30 años (Manual Renta 2025, pág. 415).",
    },
    {
      fichas: Object.values(COMPRA),
      motivo:
        "Madrid: la adquisición de vivienda en municipios en riesgo de despoblación y por nacimiento o adopción de hijos son incompatibles para las mismas inversiones (Manual Renta 2025, págs. 419, 429 y 430).",
      mismoHecho: siempre,
    },
    {
      fichas: [
        "madrid_inversion_entidades_nuevas_reciente_creacion",
        "madrid_inversiones_mercado_alternativo_bursatil",
        NUEVOS_RESIDENTES,
      ],
      motivo:
        "Madrid: las inversiones en entidades nuevas, en el mercado alternativo bursátil y de nuevos contribuyentes procedentes del extranjero son incompatibles para las mismas inversiones (Manual Renta 2025, págs. 434, 436 y 438).",
      mismoHecho: siempre,
    },
  ],
}
