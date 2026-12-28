import { type Comunidad2025, siempre } from "../comunidad"
import { eur } from "../cuantia"
import { alguna, catalogoConBiHasta, catalogoSi, sinAyuda } from "../hechos"

export const asturias: Comunidad2025 = {
  reglas: {
    // Págs. 93-94: el joven de hasta 35 años lo es también el ejercicio en que cumple 36. El límite
    // se reparte entre quienes tienen derecho.
    asturias_arrendamiento_vivienda_habitual: (h) => {
      h.biHasta(3_500_000n)
      const protegido = h.colectivo || h.edad <= 36
      return h.base
        .porcentaje(protegido ? 3000n : 1000n)
        .hasta(eur(protegido ? 150_000n : 50_000n).entre(h.titulares))
    },

    // Págs. 96-97: uno o dos ascendientes con dos hijos sin título ('colectivoCualificado') se
    // equiparan a la general, solo con BI hasta 35.000 €.
    asturias_familias_numerosas: (h) => {
      if (h.numerosa === undefined) {
        if (!h.colectivo)
          h.exige(
            "'modalidad.categoriaFamiliaNumerosa', o 'colectivoCualificado: true' si es una familia de uno o dos ascendientes con dos hijos"
          )
        h.biHasta(3_500_000n)
      }
      return eur(h.numerosa === "especial" ? 200_000n : 100_000n).entre(
        h.titulares
      )
    },

    // Págs. 98-99: en acogimiento no preadoptivo, según los días de convivencia.
    asturias_acogimiento_familiar_menores: (h) =>
      h.repartida((p) =>
        eur(p.dias >= 183 ? 50_000n : p.dias > 90 ? 25_000n : 0n)
      ),

    // Págs. 120-121.
    asturias_cuidado_descendientes_hasta_25: (h) => {
      h.biHasta(3_500_000n)
      if (h.devengoAntesDe("2025-12-31"))
        h.declarar(
          "con devengo anterior al 31-12-2025 rige la escala anterior (pág. 120)"
        )
      return h.repartida((p) =>
        p.edad > 25
          ? h.declarar(
              "el año en que el descendiente cumple 26 la cuantía va por meses (pág. 121)"
            )
          : eur(60_000n)
      )
    },

    // Págs. 100-103: el segundo tramo es el de los concejos en riesgo de despoblamiento. Las ayudas
    // del Principado se restan después del límite.
    asturias_centros_cero_tres: (h) => {
      const [techo, tipo, tope] = h.municipio
        ? ([3_500_000n, 3000n, 100_000n] as const)
        : ([2_600_000n, 1500n, 50_000n] as const)
      h.biHasta(techo)
      if (h.devengoAntesDe("2025-12-31"))
        h.declarar(
          "con devengo anterior al 31-12-2025 rige la delimitación territorial anterior (pág. 103)"
        )
      if (h.personasHasta(3).some((p) => p.edad === 3))
        h.declarar(
          "el año en que el hijo cumple 3 la deducción y el límite van por meses (pág. 102)"
        )
      return h.repartida((p) =>
        p.gasto.porcentaje(tipo).hasta(eur(tope)).menos(p.ayudas)
      )
    },

    // Págs. 125-126: la edad es la de cada gasto y quien pasa por dos tramos en el año aplica el
    // mayor, así que con 26, 31 o 36 años al devengo hace falta la fecha de nacimiento.
    asturias_gastos_vitales_hasta_35: (h) => {
      const e = h.edad
      h.biHasta(2_800_000n)
      h.edadHasta(36)
      if (e === 26 || e === 31 || e === 36)
        h.declarar(
          `con ${e} años al devengo el límite depende de la fecha en que los cumplió${e === 36 ? " y de la de cada gasto" : ""} (págs. 125-126)`
        )
      return h.basePropia.hasta(
        eur(e <= 25 ? 200_000n : e <= 30 ? 150_000n : 100_000n)
      )
    },

    // Págs. 103-105: se reparte la deducción, no el límite: cada uno aplica el límite entero a su
    // parte del gasto y resta su parte de la ayuda.
    asturias_libros_texto_material_escolar: (h) => {
      h.biHasta(2_600_000n)
      const limite = eur(
        h.numerosa !== undefined
          ? 7_500n
          : h.bi <= 650_000n
            ? 5_000n
            : h.bi <= 1_000_000n
              ? 3_750n
              : 2_500n
      )
      return h.porPersona((p) =>
        p.gasto
          .entre(p.titulares)
          .hasta(limite)
          .menos(p.ayudas.entre(p.titulares))
      )
    },

    // Págs. 108-110: el abono propio (`baseCentimos`) y el 10 % del de cada descendiente
    // (`personas`), que se reparte entre los ascendientes con derecho.
    asturias_transporte_publico_despoblamiento: (h) => {
      h.biHasta(3_500_000n)
      const { baseCentimos, personas } = h.solicitud
      const sinHijos =
        personas === undefined ||
        (Array.isArray(personas) && personas.length === 0)
      if (baseCentimos === undefined && sinHijos)
        h.exige(
          "'baseCentimos' (abono propio) o 'personas' (abonos de los descendientes)"
        )
      const propio = h.baseOCero.hasta(eur(10_000n))
      return sinHijos
        ? propio
        : propio.mas(
            h.repartida((p) => p.gasto.porcentaje(1000n).hasta(eur(30_000n)))
          )
    },

    // Págs. 113-115: 2.000 € con trabajos especialmente cualificados. Los tres años siguientes, según
    // la nota del Manual (pág. 114) y no el art. 14 octies, solo si sigue el trabajo cualificado.
    asturias_traslado_domicilio_fiscal_motivos_laborales: (h) =>
      h.basePropia
        .porcentaje(1500n)
        .hasta(eur(h.colectivo ? 200_000n : 100_000n)),

    // Págs. 122-123.
    asturias_ayudas_ela: (h) => h.ayudaPorTiposMedios,

    // Págs. 116-118: en zona de riesgo o de crisis demográfica, 5 %, o 10 % a quien no pasa de 35
    // años o es familia numerosa o monoparental ('colectivoCualificado'); fuera, 5 % solo hasta 35
    // años y con vivienda de hasta 250.000 €. Se reparte la base máxima.
    asturias_vivienda_determinados_colectivos: (h) => {
      h.biHasta(3_500_000n)
      const conEdad = (limite: number) => () => {
        const joven = h.edad <= limite
        if (!h.municipio) {
          if (!joven) h.sinDerecho(`edad (${h.edad}) > ${limite} años`)
          h.rentaHasta(h.valorBien, 25_000_000n, "valor de la vivienda")
        }
        const mejora = alguna(joven, h.numerosa !== undefined, h.colectivo)
        return h.base
          .hasta(eur(1_000_000n).entre(h.titulares))
          .porcentaje(h.municipio && mejora ? 1000n : 500n)
      }
      return h.lecturas(
        "la edición web admite el ejercicio en que se cumplen 36 años y el art. 14 decies y el Manual, hasta 35 (pág. 116)",
        conEdad(35),
        conEdad(36)
      )
    },

    // Págs. 92-93: 5.000 € el año de la compra o mientras dura la obra de rehabilitación
    // ('colectivoCualificado') y 1.000 € los siguientes. Entre varios solo se reparte el exceso:
    // hace falta que cada uno pueda usar su parte entera del límite.
    asturias_vivienda_protegida: (h) => {
      const limite = eur(h.colectivo ? 500_000n : 100_000n)
      const pago = h.base
      if (h.titulares === 1n) return pago.hasta(limite)
      const total = h.gastoTotal()
      if (total.compara(limite) <= 0) return pago
      const parte = limite.entre(h.titulares)
      return pago.compara(parte) >= 0
        ? parte
        : h.declarar(
            "con pagos desiguales por encima del límite conjunto, la norma no fija cómo se reparte lo que uno no usa (pág. 93)"
          )
    },

    // DL 2/2014, art. 14 terdecies.
    asturias_emancipacion_jovenes_hasta_35: catalogoSi((h) => h.edadHasta(35)),

    // Págs. 99-100 y 119-120: la base es neta de las ayudas públicas.
    asturias_certificacion_gestion_forestal_sostenible: (h) =>
      h.catalogo(h.base.menos(h.ayudas)),
    asturias_vehiculos_electricos: (h) => h.catalogo(h.base.menos(h.ayudas)),

    asturias_familias_monoparentales: catalogoConBiHasta(4_500_000n),
    asturias_segundo_sucesivos_hijos_concejos_despoblamiento:
      catalogoConBiHasta(3_500_000n),
    asturias_autonomos_concejos_despoblamiento: catalogoConBiHasta(3_500_000n),
    asturias_enfermedad_celiaca: catalogoConBiHasta(3_500_000n),
    // Pág. 90.
    asturias_acogimiento_no_remunerado_mayores_65: sinAyuda(
      "Ayuda del Principado por el acogimiento",
      catalogoConBiHasta(2_600_000n)
    ),
  },
  incompatibles: [
    {
      fichas: [
        "asturias_formacion_trabajos_cualificados_idi",
        "asturias_traslado_domicilio_fiscal_motivos_laborales",
      ],
      motivo:
        "Asturias: formación en trabajos cualificados I+D+i y traslado de domicilio fiscal por motivos laborales son incompatibles (Manual Renta 2025, págs. 112-115).",
    },
    {
      fichas: ["asturias_centros_cero_tres"],
      con: ["asturias_cuidado_descendientes_hasta_25"],
      motivo:
        "Asturias: gastos en centros de 0 a 3 años y cuidado de descendientes de hasta 25 años son incompatibles por contribuyente respecto de los mismos descendientes (Manual Renta 2025, págs. 103 y 121).",
      mismoHecho: siempre,
    },
  ],
}
