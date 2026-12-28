import { type Comunidad2025, siempre } from "../comunidad"
import { eur, suma } from "../cuantia"
import { alguna, catalogoConBiHasta, catalogoSi } from "../hechos"

export const andalucia: Comunidad2025 = {
  reglas: {
    // Págs. 45-46.
    andalucia_familia_numerosa: (h) => {
      h.biHasta(2_500_000n)
      return eur(h.categoriaNumerosa === "especial" ? 40_000n : 20_000n).entre(
        h.titulares
      )
    },

    // Págs. 39-40: el límite, y no el gasto, se reparte entre los titulares del contrato.
    andalucia_alquiler_vivienda_habitual: (h) => {
      h.biHasta(2_500_000n)
      const mejora = alguna(h.modalidad.discapacidad65 === true, h.colectivo)
      return h.base
        .porcentaje(1500n)
        .hasta(eur(mejora ? 150_000n : 120_000n).entre(h.titulares))
    },

    // Págs. 41-43: 200 € más por hijo en parto o adopción múltiple; sin límite de renta.
    andalucia_nacimiento_adopcion_acogimiento_menores: (h) => {
      const hijos = h.unidades
      return eur(
        (h.municipio ? 40_000n : 20_000n) +
          (h.partoMultiple(hijos) ? 20_000n : 0n)
      )
        .por(hijos)
        .entre(h.titulares)
    },

    // Págs. 52-53: 50 % si la entidad la crea o participa una universidad o centro de investigación.
    andalucia_inversion_acciones_participaciones_mercantiles: (h) =>
      h.colectivo
        ? h.basePropia.porcentaje(5000n).hasta(eur(1_200_000n))
        : h.basePropia.porcentaje(2000n).hasta(eur(400_000n)),

    // Págs. 44-45: `unidades` son los ascendientes de 75 años o más, y solo ellos se reparten.
    andalucia_familia_monoparental_ascendientes_mayores_75: (h) => {
      h.biHasta(8_000_000n)
      return eur(10_000n).mas(
        eur(10_000n).por(h.unidadesOCero(0n)).entre(h.titulares)
      )
    },

    // Págs. 49-50: el límite de renta solo alcanza a los 100 € por persona (Ley 5/2021, art. 18.1 y
    // 18.3; el Manual lo pone bajo «con carácter general»). Las cuotas son del titular del hogar.
    andalucia_asistencia_personas_discapacidad: (h) => {
      const personas = h.unidadesOCero(1n)
      const porCuotas = h.baseOCero.porcentaje(2000n).hasta(eur(50_000n))
      return h.bi > 8_000_000n
        ? porCuotas.con("sin parte fija, con BI mayor de 80.000,00 €")
        : suma([eur(10_000n).por(personas).entre(h.titulares), porCuotas])
    },

    // Págs. 46-47: cada progenitor por lo que paga; en gananciales, la mitad del gasto común.
    andalucia_gastos_educativos: (h) => {
      h.sinReparto(
        "'personas[].gastoCentimos' es lo pagado por el contribuyente"
      )
      h.biHasta(8_000_000n)
      return h.porPersona((p) => p.gasto.porcentaje(1500n).hasta(eur(15_000n)))
    },

    // Ley 5/2021, arts. 16 y 3.
    andalucia_contribuyente_discapacidad: catalogoSi((h) => {
      if (h.discapacidad._tag === "SinDiscapacidad")
        h.sinDerecho("contribuyente sin discapacidad >= 33 %")
      h.biHasta(2_500_000n)
    }),

    andalucia_gastos_veterinarios_animales_compania_perros_asistencia:
      catalogoConBiHasta(8_000_000n),
    andalucia_inversion_vivienda_habitual_protegida_jovenes:
      catalogoConBiHasta(2_500_000n),
    andalucia_adopcion_internacional: catalogoConBiHasta(8_000_000n),
    andalucia_conyuge_pareja_discapacidad: catalogoConBiHasta(2_500_000n),
  },
  incompatibles: [
    {
      fichas: [
        "andalucia_nacimiento_adopcion_acogimiento_menores",
        "andalucia_familia_numerosa",
      ],
      motivo:
        "Andalucía: nacimiento/adopción de menores y familia numerosa son incompatibles en todo caso (Manual Renta 2025, págs. 45-46).",
    },
    {
      fichas: ["andalucia_nacimiento_adopcion_acogimiento_menores"],
      con: ["andalucia_adopcion_internacional"],
      motivo:
        "Andalucía: nacimiento, adopción o acogimiento es incompatible con la adopción internacional respecto de los mismos hijos (Manual Renta 2025, pág. 43; Ley 5/2021, art. 11.5).",
      mismoHecho: siempre,
    },
    {
      fichas: ["andalucia_asistencia_personas_discapacidad"],
      con: ["andalucia_ayuda_domestica"],
      motivo:
        "Andalucía: la parte de cuotas de la asistencia a personas con discapacidad es incompatible con la ayuda doméstica por la misma persona empleada (Manual Renta 2025, pág. 50; Ley 5/2021, art. 19.3).",
      mismoHecho: (s) => (s.baseCentimos ?? 0n) > 0n,
    },
  ],
}
