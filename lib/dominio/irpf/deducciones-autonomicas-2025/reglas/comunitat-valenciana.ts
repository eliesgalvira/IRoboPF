import {
  type Comunidad2025,
  INVERSION_VIVIENDA_ESTATAL,
  siempre,
} from "../comunidad"
import { type Cuantia, eur } from "../cuantia"
import { alguna, type Hechos, type Regla2025 } from "../hechos"

const REFORMA_DE_JUNIO = "2025-06-01"

/**
 * Coeficiente valenciano (págs. 537-538 y siguientes): entero con bases liquidables inferiores a
 * `desde`, en línea recta hasta cero en `hasta` y sin derecho por encima. Cada ficha dice si reduce el
 * importe o el límite.
 */
const conCoeficiente = (
  h: Hechos,
  desde = 2_700_000n,
  hasta = 3_000_000n
): ((c: Cuantia) => Cuantia) => {
  h.rentaHasta(h.bl, hasta, "bases liquidables")
  return (c) => (h.bl < desde ? c : c.por(hasta - h.bl, hasta - desde))
}

/** Banda de las deducciones de música, salud y deporte. */
const conCoeficiente60 = (h: Hechos) =>
  conCoeficiente(h, 5_400_000n, 6_000_000n)

/**
 * Un máximo por vivienda, en la proporción en que es del contribuyente cuando otro declarante tiene
 * derecho por ella (págs. 596 y 599).
 */
const segunTitularidad = (h: Hechos, maximo: Cuantia): Cuantia => {
  if (h.titulares === 1n) return maximo
  const { num, den } = h.cuotaUnica
  return maximo.por(num, den)
}

/** Importe por unidad reducido por el coeficiente y repartido. */
const porUnidad = (h: Hechos, importe: bigint, unidades: bigint): Cuantia =>
  conCoeficiente(h)(eur(importe).por(unidades)).entre(h.titulares)

/** Los gastos por otra persona se reparten: la ley divide la base y el Manual habla del importe. */
const repartoDudoso = (
  h: Hechos,
  regla: (propia: (gasto: Cuantia) => Cuantia) => Cuantia
): Cuantia =>
  h.lecturas(
    "con dos declarantes con derecho, la ley reparte la base y el Manual cita el importe, y aquí no coinciden (págs. 613-616)",
    () => regla((gasto) => gasto.entre(h.titulares)),
    () => regla((gasto) => gasto).entre(h.titulares)
  )

/**
 * Escala de los donativos: 20 % hasta el corte y 25 % del exceso. El corte es de 250 €, y de 150 € con
 * devengo anterior al 1-6-2025 (Ley 5/2025) y en las de la COVID-19.
 */
const escala = (base: Cuantia, corte: Cuantia): Cuantia =>
  base.hasta(corte).porcentaje(2000n).mas(base.menos(corte).porcentaje(2500n))
const CORTE_ANTERIOR = eur(15_000n)
const corte = (h: Hechos): Cuantia =>
  h.devengoAntesDe(REFORMA_DE_JUNIO) ? CORTE_ANTERIOR : eur(25_000n)

const PATRIMONIO = {
  bienes: "valenciana_donaciones_bienes_patrimonio_cultural",
  donativos: "valenciana_donativos_conservacion_patrimonio_cultural",
  titulares: "valenciana_conservacion_patrimonio_cultural_titulares",
}
const LENGUA = "valenciana_donaciones_lengua_valenciana"
const OTROS_FINES =
  "valenciana_donaciones_cesiones_fines_culturales_cientificos_deportivos"

/** La ley pone una escala al inicio de la letra q y la AEAT, una por concepto (págs. 575-579). */
const unicaDeLaLetraQ = (h: Hechos): void =>
  h.sola(
    Object.values(PATRIMONIO),
    (otra) =>
      `con ${otra} la escala puede aplicarse una vez a toda la letra q o una vez por concepto (págs. 575-579)`
  )

/** Base limitada al 30 % de las bases liquidables, límite común a q.2, q.3, r y s (pág. 585). */
const baseHasta30 = (h: Hechos): Cuantia => {
  const limite = h.porcentajeDeBases(3000n)
  h.baseCompartida(
    [PATRIMONIO.donativos, PATRIMONIO.titulares, LENGUA, OTROS_FINES],
    limite,
    "art. 4.Dos; pág. 585"
  )
  return h.basePropia.hasta(limite)
}

/** Conservación del patrimonio cultural, por donativo o por su titular (págs. 576-580). */
const conservacion: Regla2025 = (h) => {
  unicaDeLaLetraQ(h)
  return escala(baseHasta30(h), corte(h))
}

/** Donativos de la COVID-19 (págs. 619-621): la reforma de 2025 no tocó la DA 17.ª. */
const covid: Regla2025 = (h) => escala(h.basePropia, CORTE_ANTERIOR)

/** Inversión en la vivienda habitual (págs. 558-562): 5 % por el coeficiente. */
const vivienda = (h: Hechos): Cuantia =>
  conCoeficiente(h)(h.basePropia.porcentaje(500n))

const INVERSION_ENTIDADES =
  "valenciana_inversion_entidades_nuevas_reciente_creacion"
const DANA_ENTIDADES = "valenciana_dana_aportaciones_fondos_propios_entidades"

export const comunitatValenciana: Comunidad2025 = {
  reglas: {
    // Págs. 527-532: nacidos o adoptados en 2025. Los acogimientos y guardas (por días y con su propio
    // orden) y los hijos de 2023 y 2024 van por importe declarado.
    valenciana_nacimiento_adopcion_guarda_acogimiento: (h) => {
      if (h.devengoAntesDe(REFORMA_DE_JUNIO))
        h.declarar(
          "con devengo anterior al 1-6-2025 la cuantía es de 300 € por hijo (pág. 528)"
        )
      return conCoeficiente(h)(
        h.repartida((p) => p.porOrden([60_000n, 75_000n, 90_000n]))
      )
    },

    // Págs. 532-533: una vez por el grupo.
    valenciana_nacimiento_adopcion_multiples: (h) => porUnidad(h, 24_600n, 1n),

    // Págs. 533-537: el segundo importe es cuando convive con otra persona que también da derecho.
    valenciana_nacimiento_adopcion_acogimiento_discapacidad: (h) =>
      porUnidad(h, h.colectivo ? 30_300n : 24_600n, h.unidades),

    // Págs. 537-540: familia numerosa o monoparental, según la categoría de su título.
    valenciana_familia_numerosa_monoparental: (h) =>
      (h.categoriaNumerosa === "especial"
        ? conCoeficiente(h, 3_100_000n, 3_500_000n)(eur(66_000n))
        : conCoeficiente(h)(eur(33_000n))
      ).entre(h.titulares),

    // Págs. 540-544: el límite, por los días con requisitos; con dos declarantes se reparte.
    valenciana_custodia_guarderias_menores_3: (h) => {
      const coeficiente = conCoeficiente(h)
      return h.repartida((p) =>
        p.gasto
          .porcentaje(1500n)
          .hasta(coeficiente(eur(29_700n)).por(p.dias, h.diasPeriodo))
      )
    },

    // Págs. 544-549: por mes con requisitos, hasta las cotizaciones de la trabajadora. Antes de la
    // reforma de junio el límite era por cada hijo.
    valenciana_conciliacion_trabajo_familia: (h) => {
      const coeficiente = conCoeficiente(h)
      if (h.personas.length > 1 && h.devengoAntesDe(REFORMA_DE_JUNIO))
        h.declarar(
          "con devengo anterior al 1-6-2025 el límite de cotizaciones es por cada hijo (pág. 546)"
        )
      const importe = h.porPersona((p) =>
        coeficiente(eur(46_000n)).por(p.meses, 12n)
      )
      const cotizaciones = h.base
      return h.lecturas(
        "con dos con derecho, el límite de las cotizaciones puede ir antes o después del reparto (págs. 546-549)",
        () => importe.entre(h.titulares).hasta(cotizaciones),
        () => importe.hasta(cotizaciones).entre(h.titulares)
      )
    },

    // Págs. 549-551.
    valenciana_discapacidad_65: (h) => {
      h.edadDesde(65)
      if (h.discapacidad._tag === "SinDiscapacidad")
        h.sinDerecho("contribuyente sin discapacidad >= 33 %")
      return conCoeficiente(h)(eur(19_700n))
    },

    // Págs. 551-553.
    valenciana_ascendientes_mayores_discapacidad: (h) =>
      porUnidad(h, 19_700n, h.unidadesOCero(1n)),

    // Págs. 553-557: la mitad de las cuotas de los meses con requisitos. `colectivoCualificado` es la
    // familia monoparental.
    valenciana_empleados_hogar_cuidado_personas: (h) => {
      const clases = h.personas.map((p) => p.clase("menor_5", "ascendiente"))
      const menores = clases.filter((c) => c === "menor_5").length
      const mayores = clases.length - menores
      const limite = eur(
        menores === 0
          ? 0n
          : alguna(menores > 1, h.colectivo)
            ? 110_000n
            : 66_000n
      ).mas(eur(mayores === 0 ? 0n : mayores > 1 ? 55_000n : 33_000n))
      return h.base
        .porcentaje(5000n)
        .hasta(conCoeficiente(h)(limite).entre(h.titulares))
    },

    // Págs. 557-558: contrato iniciado en 2025.
    valenciana_arrendador_renta_precio_referencia: (h) =>
      h.basePropia.hasta(eur(330_000n)).porcentaje(500n),

    // Págs. 558-560.
    valenciana_primera_vivienda_menores_35: (h) => {
      h.edadHasta(35)
      return vivienda(h)
    },

    // Págs. 560-562: `colectivoCualificado` es la discapacidad intelectual o mental del 33 %.
    valenciana_vivienda_discapacidad: (h) => {
      if (h.discapacidad._tag === "SinDiscapacidad")
        h.sinDerecho("sin discapacidad")
      if (!alguna(h.con65, h.colectivo))
        h.sinDerecho(
          "discapacidad del 33 al 64 % que no es intelectual o mental"
        )
      return vivienda(h)
    },

    // Págs. 563-564: el contribuyente elige entre 112 €, repartidos entre los ejercicios de imputación
    // (`unidades`), y el tipo medio sobre la ayuda.
    valenciana_vivienda_ayudas_publicas: (h) =>
      h.clase("importe_fijo", "tipo_medio") === "importe_fijo"
        ? eur(11_200n).entre(h.unidades)
        : h.ayudaPorTipoMedioAutonomico,

    // Págs. 564-568: cuentan la edad, la discapacidad (`discapacidad65`, también la intelectual del
    // 33 %) y ser víctima de violencia de género (`colectivoCualificado`), y las dos últimas valen
    // para todos los días del contrato.
    valenciana_arrendamiento_cesion_uso_vivienda: (h) => {
      const coeficiente = conCoeficiente(h)
      const discapacidad = alguna(h.con65, h.modalidad.discapacidad65 === true)
      const { length: otras } = [discapacidad, h.colectivo].filter(Boolean)
      const conCondiciones = (n: number) => () => {
        const [tipo, tope] =
          n === 0
            ? [2000n, 80_000n]
            : n === 1
              ? [2500n, 95_000n]
              : [3000n, 110_000n]
        return h.base
          .porcentaje(tipo)
          .hasta(
            coeficiente(eur(tope))
              .por(h.diasContrato, h.diasPeriodo)
              .entre(h.titulares)
          )
      }
      return h.lecturas(
        "con 36 años al devengo, el porcentaje y el límite cambian el día en que los cumplió (pág. 565)",
        conCondiciones(h.edad <= 35 ? otras + 1 : otras),
        conCondiciones(h.edad <= 36 ? otras + 1 : otras)
      )
    },

    // Págs. 568-570.
    valenciana_arrendamiento_actividad_distinto_municipio: (h) =>
      h.base
        .porcentaje(1000n)
        .hasta(
          conCoeficiente(h)(eur(22_400n))
            .por(h.diasContrato, h.diasPeriodo)
            .entre(h.titulares)
        ),

    // Págs. 570-574: la base máxima es por vivienda y se reparte según lo que paga cada uno.
    valenciana_autoconsumo_renovables: (h) =>
      h.basePropia
        .menos(h.ayudas)
        .hasta(h.partePagada(eur(880_000n)))
        .porcentaje(
          h.clase("vivienda_habitual", "segunda_residencia") ===
            "vivienda_habitual"
            ? 4000n
            : 2000n
        ),

    // Págs. 574-575: sin el límite del 30 % de las bases.
    valenciana_donaciones_finalidad_ecologica: (h) =>
      escala(h.basePropia, corte(h)),

    // Págs. 575-576: valor certificado del bien, sin el límite del 30 %.
    [PATRIMONIO.bienes]: (h) => {
      unicaDeLaLetraQ(h)
      return escala(h.basePropia, corte(h))
    },
    [PATRIMONIO.donativos]: conservacion,
    [PATRIMONIO.titulares]: conservacion,

    // Pág. 579.
    [LENGUA]: (h) => escala(baseHasta30(h), corte(h)),

    // Págs. 580-585: 25 %, salvo el primer tramo de la donación que ya da deducción estatal.
    [OTROS_FINES]: (h) => {
      const base = baseHasta30(h)
      return h.clase("sin_deduccion_estatal", "con_deduccion_estatal") ===
        "con_deduccion_estatal"
        ? escala(base, corte(h))
        : base.porcentaje(2500n)
    },

    // Págs. 585-586: `unidadFamiliar` reúne a quienes tienen el mínimo por los mismos descendientes y
    // a estos.
    valenciana_dos_o_mas_descendientes: (h) => {
      const { bi } = h.unidadFamiliar(
        "el límite de 30.000,00 € suma las bases imponibles de los descendientes y de todos los que tienen el mínimo por ellos"
      )
      h.rentaHasta(bi, 3_000_000n, "BI familiar")
      return h.cuotaRestante().porcentaje(1000n)
    },

    // Págs. 586-588: `cifraAnteriorCentimos` son los intereses de 2024.
    valenciana_incremento_costes_financiacion_vivienda: (h) => {
      const limite = conCoeficiente(h)(eur(10_000n))
      if (h.ejercicioOrigen(1980, 2024) === 2024)
        h.declarar(
          "con un préstamo de 2024 los intereses de 2025 se prorratean por los días de ese año, y el Manual titula ese supuesto con los préstamos de 2023 (pág. 587)"
        )
      return h.basePropia
        .menos(eur(h.cifraAnterior))
        .porcentaje(5000n)
        .hasta(limite)
    },

    // Págs. 588-592: `dias` son los de desempleo inscrito que cuentan por cada escolar.
    valenciana_material_escolar: (h) =>
      conCoeficiente(h)(
        h.repartida((p) => eur(11_000n).por(p.dias, h.diasPeriodo))
      ),

    // Págs. 592-597: obras desde 2017. `colectivoCualificado` es la accesibilidad por discapacidad
    // desde 2022.
    valenciana_obras_conservacion_mejora_periodo: (h) => {
      const coeficiente = conCoeficiente(h)
      const tipo = h.colectivo ? 5000n : 2000n
      const maxima = segunTitularidad(h, eur(550_000n))
      const base = h.base.menos(h.ayudas)
      return h.lecturas(
        "el coeficiente se aplica al importe o al límite y aquí no coinciden (págs. 596-597)",
        () => coeficiente(base.hasta(maxima).porcentaje(tipo)),
        () => base.porcentaje(tipo).hasta(coeficiente(maxima.porcentaje(tipo)))
      )
    },

    // Págs. 597-599: `saldoBaseCentimos` es lo que le queda al contribuyente de su parte de la base
    // acumulada de 5.000 € por vivienda.
    valenciana_obras_conservacion_mejora_2014_2015: (h) => {
      const maxima = segunTitularidad(
        h,
        conCoeficiente(h, 2_300_000n, 2_500_000n)(eur(450_000n))
      )
      return h.base
        .menos(h.ayudas)
        .hasta(maxima)
        .hasta(h.saldoBase)
        .porcentaje(
          h.clase("obras_2014", "obras_2015") === "obras_2014" ? 1000n : 2500n
        )
    },

    // Págs. 599-600.
    valenciana_abonos_culturales: (h) => {
      h.rentaMenorDe(h.bl, 5_000_000n, "bases liquidables")
      return h.basePropia.hasta(eur(16_500n)).porcentaje(2100n)
    },

    // Págs. 600-604: el máximo de la Orden 5/2020 más un 10 %, por vehículo. El Manual da 750 € para la
    // bicicleta familiar en un sitio y 770 € en otro, en el ejemplo resta la ayuda del máximo y aplica el
    // coeficiente al «importe o límite».
    valenciana_vehiculos_orden_5_2020: (h) => {
      const coeficiente = conCoeficiente(h)
      const maximos = {
        bicicleta_urbana: [55_000n],
        bicicleta_familiar: [77_000n, 75_000n],
        bicicleta_electrica: [154_000n],
        kit_electrificacion: [66_000n],
        movilidad_personal: [49_500n],
      }[
        h.clase(
          "bicicleta_urbana",
          "bicicleta_familiar",
          "bicicleta_electrica",
          "kit_electrificacion",
          "movilidad_personal"
        )
      ].map((m) => eur(m).entre(h.titulares))
      const entero = (c: Cuantia) => c
      return h.lecturas(
        "el importe depende de si la ayuda se resta del precio o del máximo, de si el coeficiente reduce el importe o el máximo, o del máximo de la bicicleta familiar, que el Manual da con dos cifras (págs. 601-604)",
        ...maximos.flatMap((maximo) =>
          [
            { enMaximo: coeficiente, enImporte: entero },
            { enMaximo: entero, enImporte: coeficiente },
          ].flatMap(({ enMaximo, enImporte }) => [
            () =>
              enImporte(
                h.base.menos(h.ayudas).hasta(enMaximo(maximo))
              ).porcentaje(1000n),
            () =>
              enImporte(
                h.base.hasta(enMaximo(maximo)).menos(h.ayudas)
              ).porcentaje(1000n),
          ])
        )
      )
    },

    // Págs. 604-608: los dos límites son independientes si recaen sobre inversiones distintas.
    [INVERSION_ENTIDADES]: (h) => {
      const { ordinaria, cualificada } = h.basesPorClase
      return ordinaria
        .porcentaje(3000n)
        .hasta(eur(660_000n))
        .mas(
          cualificada
            .porcentaje(4500n)
            .hasta(eur(h.devengoAntesDe("2025-12-30") ? 990_000n : 1_500_000n))
        )
    },

    // Págs. 609-611: el incremento cuenta primero los descendientes propios y reparte lo que añaden los
    // comunes. `personas` son los que no dan derecho a otra deducción por nacimiento.
    valenciana_municipio_riesgo_despoblamiento: (h) => {
      const residencia = eur(33_000n)
      if (h.solicitud.personas === undefined) return residencia
      const titulares = h.personas
        .map((p) => p.titulares)
        .toSorted((a, b) => Number(a - b))
      const comunes = new Set(titulares.filter((t) => t > 1n))
      if (comunes.size > 1)
        h.declarar(
          "con descendientes compartidos con distinto número de personas la norma no fija el reparto del incremento (pág. 609)"
        )
      const incrementos = [13_200n, 6_600n, 6_600n]
      return titulares
        .slice(0, incrementos.length)
        .reduce(
          (total, t, i) => total.mas(eur(incrementos[i]!).entre(t)),
          residencia
        )
    },

    // Págs. 611-612: la mujer de 40 a 45 años que paga en el año tratamientos de fertilidad.
    valenciana_tratamientos_fertilidad: (h) => {
      h.edadDesde(40)
      h.edadHasta(45)
      if (h.basePropia.redondeada === 0n)
        h.sinDerecho("sin pagos por tratamientos de fertilidad")
      return conCoeficiente(h)(eur(10_000n))
    },

    // Págs. 612-614: cinco límites compatibles. `colectivoCualificado` es la familia monoparental.
    valenciana_gastos_salud: (h) => {
      const coeficiente = conCoeficiente60(h)
      const g = h.bases(
        "enfermedades_cronicas_raras",
        "dano_cerebral_alzheimer",
        "salud_bucodental",
        "salud_mental",
        "optica"
      )
      const enfermedad = alguna(h.numerosa !== undefined, h.colectivo)
        ? 15_000n
        : 10_000n
      return repartoDudoso(h, (propia) => {
        const hasta = (gasto: Cuantia, tipo: bigint, tope: bigint) =>
          propia(gasto)
            .porcentaje(tipo)
            .hasta(coeficiente(eur(tope)))
        return hasta(g.enfermedades_cronicas_raras, 10_000n, enfermedad)
          .mas(hasta(g.dano_cerebral_alzheimer, 10_000n, enfermedad))
          .mas(hasta(g.salud_bucodental, 3000n, 15_000n))
          .mas(hasta(g.salud_mental, 3000n, 15_000n))
          .mas(hasta(g.optica, 3000n, 10_000n))
      })
    },

    // Págs. 614-616: la edad y la discapacidad son las del declarante.
    valenciana_deporte_actividades_saludables: (h) => {
      const coeficiente = conCoeficiente60(h)
      const tipo =
        h.edad >= 75 || h.con65
          ? 10_000n
          : h.edad >= 65 || h.con33
            ? 5000n
            : 3000n
      return repartoDudoso(h, (propia) =>
        propia(h.base)
          .porcentaje(tipo)
          .hasta(coeficiente(eur(15_000n)))
      )
    },

    // Págs. 616-618: dos que pagan por otra persona se reparten la base.
    valenciana_fomento_formacion_musical: (h) =>
      h.base
        .menos(h.ayudas)
        .entre(h.titulares)
        .hasta(conCoeficiente60(h)(eur(15_000n))),

    // Págs. 618-621.
    valenciana_ayudas_publicas_erte_covid: (h) => h.ayudaPorTipoMedioAutonomico,
    valenciana_donaciones_covid_investigacion: covid,
    valenciana_donaciones_covid_gastos_crisis_sanitaria: covid,

    // Págs. 621-624: gastos de reparación netos de seguros y ayudas.
    valenciana_dana_danos_materiales_vivienda_habitual: (h) =>
      h.base
        .menos(h.ayudas)
        .hasta(conCoeficiente(h, 4_000_000n, 4_500_000n)(eur(200_000n)))
        .entre(h.titulares),

    // Decreto-ley 12/2024, art. 5 (pág. 624).
    [DANA_ENTIDADES]: (h) =>
      h.basePropia
        .hasta(h.porcentajeDeBases(3000n))
        .porcentaje(4500n)
        .hasta(eur(990_000n)),
  },
  incompatibles: [
    {
      fichas: ["valenciana_arrendamiento_cesion_uso_vivienda"],
      con: [
        INVERSION_VIVIENDA_ESTATAL,
        "valenciana_primera_vivienda_menores_35",
        "valenciana_vivienda_discapacidad",
        "valenciana_vivienda_ayudas_publicas",
      ],
      motivo:
        "Comunitat Valenciana: el arrendamiento de vivienda habitual exige no tener derecho a deducción alguna por inversión en vivienda habitual en el mismo período (Manual Renta 2025, pág. 566).",
    },
    {
      fichas: ["valenciana_incremento_costes_financiacion_vivienda"],
      con: [INVERSION_VIVIENDA_ESTATAL],
      motivo:
        "Comunitat Valenciana: el incremento de los costes de la financiación ajena en la inversión de la vivienda habitual exige no haber aplicado la deducción estatal por inversión en vivienda habitual (Manual Renta 2025, pág. 587).",
    },
    {
      fichas: ["valenciana_autoconsumo_renovables"],
      con: [
        "valenciana_obras_conservacion_mejora_periodo",
        "valenciana_obras_conservacion_mejora_2014_2015",
      ],
      motivo:
        "Comunitat Valenciana: la inversión en energías renovables con derecho a su propia deducción no da derecho a la de obras de conservación o mejora (Manual Renta 2025, págs. 595 y 598).",
      mismoHecho: siempre,
    },
    {
      fichas: ["valenciana_empleados_hogar_cuidado_personas"],
      con: [
        "valenciana_custodia_guarderias_menores_3",
        "valenciana_conciliacion_trabajo_familia",
        "valenciana_ascendientes_mayores_discapacidad",
      ],
      motivo:
        "Comunitat Valenciana: contratación indefinida de empleados de hogar para cuidado de personas es incompatible con custodia en guarderías, conciliación del trabajo con la vida familiar y ascendientes mayores de 75 o de 65 con discapacidad (Manual Renta 2025, págs. 542-555).",
    },
    {
      fichas: [INVERSION_ENTIDADES, DANA_ENTIDADES],
      motivo:
        "Comunitat Valenciana: las aportaciones de un ejercicio a una misma entidad no dan derecho a la deducción por entidades nuevas y a la de fondos propios de los afectados por la DANA (Manual Renta 2025, págs. 608 y 625).",
      mismoHecho: siempre,
    },
    {
      fichas: ["valenciana_vivienda_ayudas_publicas"],
      con: [
        "valenciana_primera_vivienda_menores_35",
        "valenciana_vivienda_discapacidad",
      ],
      motivo:
        "Comunitat Valenciana: las ayudas públicas para la vivienda habitual y la primera adquisición por jóvenes o la de personas con discapacidad son incompatibles para las mismas cantidades (Manual Renta 2025, págs. 560, 562 y 564).",
      mismoHecho: siempre,
    },
  ],
}
