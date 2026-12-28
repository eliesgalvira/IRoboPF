import { type Comunidad2025, siempre } from "../comunidad"
import { eur } from "../cuantia"
import { catalogoSi, type Hechos } from "../hechos"

const TECHO_BI = 4_645_500n
const DACION = "canarias_arrendamiento_dacion_pago"
const UNA_POR_BIEN =
  "Canarias: sobre un mismo bien solo cabe una deducción autonómica (art. 18 del texto refundido; Manual Renta 2025, pág. 206)."
const DONACIONES_CULTURALES =
  "canarias_donaciones_fines_culturales_deportivos_investigacion_docencia"

/** Fichas cuya suma no pasa del 15 % de la cuota íntegra autonómica (pág. 189). */
const limiteDel15 = (h: Hechos) => {
  h.sola(
    [
      "canarias_restauracion_bienes_interes_cultural",
      "canarias_inversion_vivienda_habitual",
      "canarias_rehabilitacion_energetica_vivienda",
      "canarias_adecuacion_vivienda_discapacidad",
    ],
    (otra) =>
      `${otra} comparte el límite del 15 % de la cuota íntegra autonómica y la norma no fija el reparto (pág. 189)`
  )
  return h.cuota.porcentaje(1500n)
}

export const canarias: Comunidad2025 = {
  reglas: {
    // Págs. 186-187: el segundo importe es con algún miembro con discapacidad del 65 %.
    canarias_familia_numerosa: (h) => {
      const [general, con65] =
        h.categoriaNumerosa === "especial"
          ? [79_600n, 145_900n]
          : [59_700n, 132_600n]
      return eur(h.modalidad.discapacidad65 === true ? con65 : general).entre(
        h.titulares
      )
    },

    // Págs. 181-182: 600 € más por el primer o segundo hijo con discapacidad del 65 %; desde el
    // tercero son 1.100 € si sobreviven los anteriores.
    canarias_nacimiento_adopcion_hijos: (h) => {
      h.biHasta(TECHO_BI)
      return h.repartida((p) => {
        const porHijo = p.porOrden([
          26_500n,
          26_500n,
          53_000n,
          79_600n,
          92_800n,
        ])
        if (!p.con65) return porHijo
        return p.orden > 2
          ? h.declarar(
              `el complemento por discapacidad del hijo ${p.orden}.º depende de cuántos hijos anteriores tienen esa discapacidad y siguen vivos (pág. 182)`
            )
          : porHijo.mas(eur(60_000n))
      })
    },

    // Págs. 170-171: 17,5 % en vez de 15 % si se dona a la misma entidad los dos años anteriores.
    canarias_donaciones_entidades_sin_animo_lucro: (h) => {
      const base = h.basePropia.hasta(h.porcentajeDeBases(1000n))
      return base
        .hasta(eur(15_000n))
        .porcentaje(2000n)
        .mas(base.menos(eur(15_000n)).porcentaje(h.colectivo ? 1750n : 1500n))
    },

    // Págs. 201-203: «mayor de 65» se lee como en el mínimo del contribuyente, 65 años cumplidos.
    canarias_gasto_enfermedad: (h) => {
      const gasto = h.basePropia.menos(h.ayudas).porcentaje(1200n)
      return gasto.hasta(
        eur(
          h.bi > TECHO_BI
            ? 15_000n
            : h.con65 || h.edad >= 65
              ? 60_000n
              : 50_000n
        )
      )
    },

    // Págs. 183-184.
    canarias_acogimiento_menores: (h) =>
      h.repartida((p) => eur(33_000n).por(p.dias, h.diasPeriodo)),

    // Págs. 184-185.
    canarias_familias_monoparentales: (h) => {
      h.biHasta(TECHO_BI)
      return eur(13_300n)
    },

    // Págs. 185-186.
    canarias_custodia_guarderias: (h) => {
      h.biHasta(TECHO_BI)
      if (h.personasHasta(3).some((p) => p.edad === 3))
        h.declarar(
          "el año en que el hijo cumple 3 el importe y el límite van por meses (pág. 186)"
        )
      return h.repartida((p) => p.gastoHasta(1800n, 53_000n))
    },

    // Págs. 203-204: `unidades` son los familiares y `baseCentimos`, las cuotas de empleado de
    // hogar. El texto legal limita por renta toda la deducción y la AEAT, solo la primera parte.
    canarias_familiares_dependientes_discapacidad: (h) => {
      const porFamiliares = eur(60_000n)
        .por(h.unidadesOCero(1n))
        .entre(h.titulares)
      const porCuotas = h.baseOCero
        .menos(h.ayudas)
        .porcentaje(2000n)
        .hasta(eur(50_000n))
      if (h.bi <= TECHO_BI) return porFamiliares.mas(porCuotas)
      return h.lecturas(
        "con BI mayor de 46.455,00 € el texto legal limita toda la deducción y la AEAT solo la primera parte (pág. 204)",
        () => porCuotas,
        () => eur(0n)
      )
    },

    // Pág. 183: acumulables.
    canarias_discapacidad_mayores_65: (h) => {
      h.biHasta(TECHO_BI)
      return eur(h.discapacidad._tag === "SinDiscapacidad" ? 0n : 40_000n).mas(
        eur(h.edad >= 65 ? 16_000n : 0n)
      )
    },

    // Pág. 167.
    canarias_donaciones_finalidad_ecologica: (h) =>
      h.basePropia
        .porcentaje(1000n)
        .hasta(h.cuota.porcentaje(1000n))
        .hasta(eur(15_000n)),

    // Págs. 168-169.
    canarias_donaciones_patrimonio_historico: (h) =>
      h.basePropia
        .porcentaje(2000n)
        .hasta(h.cuota.porcentaje(1000n))
        .hasta(eur(15_000n)),

    // Págs. 169-170: la clase es la letra del art. 4 bis, cada una con su base máxima.
    [DONACIONES_CULTURALES]: (h) => {
      const { a, b, c, d, e, f } = h.bases("a", "b", "c", "d", "e", "f")
      return a
        .hasta(eur(5_000_000n))
        .mas(b.hasta(eur(300_000n)))
        .mas(c.hasta(eur(300_000n)))
        .mas(d.hasta(eur(5_000_000n)))
        .mas(e.hasta(eur(5_000_000n)))
        .mas(f.hasta(eur(5_000_000n)))
        .porcentaje(1500n)
        .hasta(h.cuota.porcentaje(500n))
    },

    // Págs. 196-197: el límite va por vivienda y se reparte por la cuota de cada contribuyente.
    canarias_adecuacion_inmueble_arrendamiento: (h) => {
      if (h.unidades > 1n || h.titulares > 1n)
        h.declarar(
          "el límite de 150 € va por vivienda y se reparte por la cuota de cada contribuyente con derecho, y la solicitud no separa ni lo uno ni lo otro (pág. 197)"
        )
      return h.base.menos(h.ayudas).porcentaje(1000n).hasta(eur(15_000n))
    },

    // Págs. 195-196.
    [DACION]: (h) => {
      h.biHasta(TECHO_BI)
      return h.basePropia.menos(h.ayudas).porcentaje(2500n).hasta(eur(120_000n))
    },

    // Págs. 193-195: el alquiler tiene que pasar del 10 % de la BI. Con ayudas, la norma no aclara
    // si se descuentan del alquiler o de la BI.
    canarias_alquiler_vivienda_habitual: (h) => {
      h.biHasta(TECHO_BI)
      const alquiler = h.basePropia
      const neto = alquiler.menos(h.ayudas)
      const bi = eur(h.bi > 0n ? h.bi : 0n)
      const siSupera = (pago: typeof neto, renta: typeof neto) => () =>
        pago.compara(renta.porcentaje(1000n)) > 0
          ? neto
              .porcentaje(2400n)
              .hasta(eur(h.edad < 40 || h.edad >= 75 ? 76_000n : 74_000n))
          : h.sinDerecho("el alquiler no supera el 10 % de la BI")
      return h.lecturas(
        "el alquiler supera el 10 % de la BI según se descuenten las subvenciones del alquiler o de la BI (pág. 194)",
        siSupera(neto, bi),
        siSupera(alquiler, bi.menos(h.ayudas))
      )
    },

    // Págs. 187-189.
    canarias_inversion_vivienda_habitual: (h) => {
      const limite = limiteDel15(h)
      const joven = h.edad < 40
      h.rentaMenorDe(h.bi, TECHO_BI, "BI")
      return h.basePropia
        .menos(h.ayudas)
        .hasta(eur(600_000n))
        .porcentaje(
          h.bi < 2_603_500n ? (joven ? 550n : 500n) : joven ? 400n : 350n
        )
        .hasta(limite)
    },

    // Págs. 189-192: el art. 14 bis.5 reparte el importe entre los declarantes con derecho y la AEAT
    // solo desarrolla el máximo personal.
    canarias_rehabilitacion_energetica_vivienda: (h) => {
      const limite = limiteDel15(h)
      const base = h.base.menos(h.ayudas)
      const conBase = (base: typeof limite) =>
        base.hasta(eur(700_000n)).porcentaje(1200n)
      return h
        .lecturas(
          "con varios titulares la norma no dice si la base máxima de 7.000 € es común o de cada uno (pág. 190)",
          () => conBase(base).entre(h.titulares),
          () => conBase(base.entre(h.titulares))
        )
        .hasta(h.cuota.porcentaje(1000n))
        .hasta(limite)
    },

    // Págs. 192-193: `personas` son las afectadas, el contribuyente incluido si es una de ellas. El
    // tipo depende de su edad.
    canarias_adecuacion_vivienda_discapacidad: (h) => {
      const limite = limiteDel15(h)
      const tipos = h.personas.map((p) => {
        if (p.discapacidadAcreditada !== "Discapacidad65OMas")
          h.exige(
            "que las personas afectadas tengan discapacidad del 65 % o más"
          )
        return p.edad >= 65 ? 1800n : 1400n
      })
      return h
        .lecturas(
          "la obra beneficia a personas con porcentajes distintos y la norma no reparte la base (pág. 192)",
          ...tipos.map(
            (tipo) => () =>
              h.base
                .menos(h.ayudas)
                .hasta(eur(1_500_000n).entre(h.titulares))
                .porcentaje(tipo)
          )
        )
        .hasta(limite)
    },

    // Págs. 197-199.
    canarias_primas_seguro_impago_arrendamientos: (h) =>
      h.basePropia.menos(h.ayudas).porcentaje(7500n).hasta(eur(15_000n)),

    // Págs. 199-200: por la cuota de cada vivienda, en cinco como máximo.
    canarias_puesta_viviendas_mercado_arrendamiento: (h) => {
      const cuotas = h.cuotas
      const [primera] = cuotas
      if (
        cuotas.length > 5 &&
        cuotas.some((c) => c.num * primera!.den !== primera!.num * c.den)
      )
        h.declarar(
          "con más de cinco viviendas de cuotas distintas, quien declara elige las cinco (pág. 199)"
        )
      return h.porCuota(100_000n, 5)
    },

    // Págs. 204-205.
    canarias_cuotas_seguridad_social_empleados_hogar: (h) =>
      h.basePropia.menos(h.ayudas).porcentaje(2000n).hasta(eur(50_000n)),

    // Págs. 179-181: la segunda clase es la de las creadas o participadas por universidades o
    // centros de investigación y las sociedades laborales o cooperativas.
    canarias_inversion_entidades_nuevas_reciente_creacion: (h) =>
      h.colectivo
        ? h.basePropia.porcentaje(3000n).hasta(eur(600_000n))
        : h.basePropia.porcentaje(2000n).hasta(eur(400_000n)),

    // Pág. 173.
    canarias_restauracion_bienes_interes_cultural: (h) => {
      limiteDel15(h)
      return h.basePropia
        .menos(h.ayudas)
        .porcentaje(1000n)
        .hasta(h.cuota.porcentaje(1000n))
    },

    // Págs. 176-178: 133 € por el primero y 66 € por cada uno de los demás.
    canarias_estudios_no_superiores: (h) => {
      const limite = eur(13_300n).mas(eur(6_600n).por(h.unidades - 1n))
      h.biHasta(TECHO_BI)
      return h.base.menos(h.ayudas).hasta(limite).entre(h.titulares)
    },

    // Págs. 173-176: por descendiente menor de 25 años.
    canarias_estudios_educacion_superior: (h) => {
      h.biHasta(TECHO_BI)
      const fuera = h.bl < 3_706_200n ? 192_000n : 180_000n
      return h
        .repartida((p) =>
          eur(
            p.edad >= 25
              ? 0n
              : p.clase("otra_isla", "misma_isla") === "otra_isla"
                ? fuera
                : 90_000n
          )
        )
        .hasta(h.cuota.porcentaje(4000n))
    },

    // Págs. 178-179: el año del traslado y el siguiente, con la BI del año del traslado.
    canarias_traslado_residencia_otra_isla_trabajo: (h) => {
      if (h.ejercicioOrigen(2024) === 2025) h.biHasta(TECHO_BI)
      else h.rentaHasta(h.cifraAnterior, 4_550_000n, "BI de 2024")
      return eur(30_000n).hasta(h.cuotaTrabajoActividades)
    },

    // Págs. 200-201.
    canarias_contribuyentes_desempleados: catalogoSi((h) => {
      const integro = h.integroTrabajo
      const neto =
        h.caso.netoReducidoTrabajo ??
        h.exige("el rendimiento neto reducido del trabajo (casilla 0025)")
      if (integro <= 1_587_600n)
        h.sinDerecho("rendimientos íntegros del trabajo de hasta 15.876,00 €")
      h.rentaHasta(integro, 2_200_000n, "rendimientos íntegros del trabajo")
      h.rentaHasta(h.bi - neto, 160_000n, "BI sin el trabajo")
    }),
  },
  incompatibles: [
    {
      fichas: [
        "canarias_adecuacion_inmueble_arrendamiento",
        "canarias_primas_seguro_impago_arrendamientos",
        "canarias_puesta_viviendas_mercado_arrendamiento",
      ],
      motivo: UNA_POR_BIEN,
      mismoHecho: siempre,
    },
    {
      fichas: [DACION, "canarias_alquiler_vivienda_habitual"],
      motivo: UNA_POR_BIEN,
      mismoHecho: siempre,
    },
    {
      fichas: [DACION, "canarias_inversion_vivienda_habitual"],
      motivo: UNA_POR_BIEN,
      mismoHecho: siempre,
    },
    {
      fichas: [DONACIONES_CULTURALES],
      con: ["canarias_inversion_entidades_nuevas_reciente_creacion"],
      motivo:
        "Canarias: una misma acción o participación no da derecho a la letra f de las aportaciones a empresas de base tecnológica y a la inversión en entidades nuevas (Manual Renta 2025, págs. 170 y 181).",
      mismoHecho: (s) => s.partidas?.some((p) => p.clase === "f") === true,
    },
    {
      fichas: ["canarias_donaciones_entidades_sin_animo_lucro"],
      con: ["canarias_donaciones_finalidad_ecologica", DONACIONES_CULTURALES],
      motivo:
        "Canarias: las cantidades aportadas a los mismos beneficiarios no dan derecho a la deducción por donaciones a entidades sin ánimo de lucro y a la ecológica o la cultural (Manual Renta 2025, pág. 171).",
      mismoHecho: siempre,
    },
  ],
}
