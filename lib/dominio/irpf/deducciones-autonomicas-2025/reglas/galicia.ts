import { type Comunidad2025, siempre } from "../comunidad"
import { type Cuantia, eur, suma } from "../cuantia"
import { alguna, type Hechos, type Regla2025 } from "../hechos"

const RENTA_MAXIMA = 2_200_000n

/** BI menos el mínimo personal y familiar autonómico (casilla 0520). */
const rentaHasta22000 = (h: Hechos): void =>
  h.rentaHasta(h.bi - h.minimoAutonomico, RENTA_MAXIMA, "BI menos mínimo")

/** Ayudas públicas integradas en la base liquidable (págs. 386-387, 389-390, 398-399 y 402). */
const ayudaIntegrada: Regla2025 = (h) => h.ayudaPorTiposMedios

/** Porcentajes y límites de la inversión ordinaria y de la reforzada, independientes entre sí. */
const inversionPorClases =
  (
    [ordinaria, topeOrdinaria]: readonly [bigint, bigint],
    [reforzada, topeReforzada]: readonly [bigint, bigint]
  ): Regla2025 =>
  (h) => {
    const b = h.basesPorClase
    return b.ordinaria
      .porcentaje(ordinaria)
      .hasta(eur(topeOrdinaria))
      .mas(b.cualificada.porcentaje(reforzada).hasta(eur(topeReforzada)))
  }

export const galicia: Comunidad2025 = {
  reglas: {
    // Págs. 364-366: hijos de 2025; los de 2023 y 2024 tienen otra escala y van por importe declarado.
    galicia_nacimiento_adopcion_hijos: (h) => {
      const baja = h.bi - h.minimoAutonomico <= RENTA_MAXIMA
      const multiple = h.partoMultiple(BigInt(h.personas.length))
      return h
        .repartida((p) =>
          (baja
            ? p.porOrden([36_000n, 120_000n, 240_000n])
            : eur(multiple ? 36_000n : 30_000n)
          ).por(p.con33 ? 2n : 1n)
        )
        .porcentaje(h.municipio ? 12_000n : 10_000n)
    },

    // Págs. 366-367: el doble si el contribuyente o un hijo tiene discapacidad del 65 %.
    galicia_familias_dos_hijos: (h) =>
      eur(h.modalidad.discapacidad65 === true ? 50_000n : 25_000n).entre(
        h.titulares
      ),

    // Págs. 367-368.
    galicia_familia_numerosa: (h) => {
      const importe = h.categoriaNumerosa === "especial" ? 40_000n : 25_000n
      return eur(importe)
        .mas(eur(25_000n).por(BigInt(Math.max(0, h.numeroHijos(3) - 2))))
        .por(h.modalidad.discapacidad65 === true ? 2n : 1n)
        .entre(h.titulares)
    },

    // Págs. 368-369.
    galicia_acogimiento_menores: (h) =>
      eur(30_000n).por(h.unidades).entre(h.titulares),

    // Págs. 369-370: `numeroHijos` son los de hasta 3 años.
    galicia_cuidado_hijos_menores: (h) => {
      rentaHasta22000(h)
      return h.base
        .porcentaje(3000n)
        .hasta(eur(h.numeroHijos(1) >= 2 ? 60_000n : 40_000n))
        .entre(h.titulares)
    },

    // Págs. 370-371: `colectivoCualificado` es una equivalencia gallega del 65 %.
    galicia_discapacidad_mayor_65_ayuda_terceras_personas: (h) => {
      h.edadDesde(65)
      if (!alguna(h.con65, h.colectivo))
        h.sinDerecho("discapacidad inferior al 65 %")
      rentaHasta22000(h)
      return h.basePropia.porcentaje(1000n).hasta(eur(60_000n))
    },

    // Págs. 371-373: `numeroHijos` son los menores de edad.
    galicia_alquiler_vivienda_habitual: (h) => {
      h.edadHasta(35)
      h.biHasta(RENTA_MAXIMA)
      if (h.titulares > 1n || h.unidades > 1n)
        h.declarar(
          "el límite es por contrato y, entre dos titulares, el porcentaje depende de los hijos y la discapacidad de cada uno (págs. 371-373)"
        )
      const [tipo, tope] =
        (h.modalidad.numeroHijos ?? 0) >= 2
          ? [2000n, 60_000n]
          : [1000n, 30_000n]
      const veces = h.con33 ? 2n : 1n
      return h.basePropia.porcentaje(tipo * veces).hasta(eur(tope * veces))
    },

    // Págs. 373-374: el límite es por todas las líneas; una común se reparte.
    galicia_nuevas_tecnologias_hogares: (h) =>
      h.base.porcentaje(3000n).hasta(eur(10_000n)).entre(h.titulares),

    // Págs. 374-376: la clase reforzada son las pymes innovadoras, de iniciativa tecnológica o
    // participadas por universidades u organismos de investigación.
    galicia_inversion_entidades_nuevas_reciente_creacion: inversionPorClases(
      [3000n, 600_000n],
      [4500n, 900_000n]
    ),
    // Págs. 377-380: la ordinaria incluye los préstamos y las garantías.
    galicia_inversion_entidades_nuevas_financiacion: inversionPorClases(
      [3000n, 2_000_000n],
      [4500n, 3_500_000n]
    ),

    // Págs. 380-381: el 15 % de cada inversión, hasta 4.000 €, en cuartas partes desde su ejercicio.
    galicia_inversion_mab: (h) =>
      suma(
        h
          .basesPorEjercicio(2022)
          .map((base) => base.porcentaje(1500n).hasta(eur(400_000n)).entre(4n))
      ),

    // Págs. 381-382.
    galicia_donaciones_idi: (h) =>
      h.basePropia.porcentaje(2500n).hasta(h.cuota.porcentaje(1000n)),

    // Págs. 382-383.
    galicia_climatizacion_agua_caliente_renovables: (h) =>
      h.basePropia.porcentaje(500n).hasta(eur(28_000n)),

    // Págs. 383-384.
    galicia_rehabilitacion_centros_historicos: (h) =>
      h.basePropia.porcentaje(1500n).hasta(eur(900_000n)),

    // Págs. 384-386. El art. 5.Quince la hace incompatible con las de los números nueve, diez y once
    // sin matiz; se sigue al Manual, que lo limita a una misma inversión.
    galicia_inversion_empresas_agrarias: (h) =>
      h.basePropia.porcentaje(2000n).hasta(eur(2_000_000n)),

    galicia_ayudas_incendios_peifoga_2025: ayudaIntegrada,
    galicia_ayudas_deportistas_alto_nivel: ayudaIntegrada,
    galicia_ayudas_ela_fenotipos: ayudaIntegrada,
    galicia_ayudas_talidomida: ayudaIntegrada,

    // Págs. 387-389: lo pagado en la obra por un propietario, hasta su cuota del coste total, y los
    // honorarios y tasas del certificado.
    galicia_obras_eficiencia_energetica: (h) => {
      const { obra, certificado } = h.bases("obra", "certificado")
      const cuota = h.cuotaUnica
      const parte = (c: Cuantia) => c.por(cuota.num, cuota.den)
      const obraPropia =
        cuota.num === cuota.den ? obra : obra.hasta(parte(h.gastoTotal(obra)))
      return obraPropia
        .hasta(eur(900_000n))
        .porcentaje(1500n)
        .mas(certificado.hasta(parte(eur(15_000n))))
    },

    // Págs. 390-391: el primer máximo es el de la vivienda habitual.
    galicia_aldeas_modelo: (h) =>
      h.basePropia
        .hasta(eur(h.colectivo ? 900_000n : 450_000n))
        .porcentaje(1500n),

    // Págs. 392-393: `saldoBaseCentimos` es lo que queda de los 10.000 € por entidad.
    galicia_inversion_proyectos_especial_interes: (h) => {
      if (h.unidades > 1n)
        h.declarar(
          "la base máxima es de 10.000,00 € por cada entidad (pág. 392)"
        )
      return h.basePropia
        .hasta(eur(1_000_000n))
        .hasta(h.saldoBase)
        .porcentaje(2000n)
    },

    // Págs. 393-396: 3.000 € al año por vivienda y `saldoBaseCentimos` de los 9.000 €, por la parte
    // pagada. Lo que excede de la base anual pasa a los ejercicios siguientes.
    galicia_adecuacion_inmueble_vacio_arrendamiento: (h) => {
      if (h.unidades > 1n)
        h.declarar(
          "con dos o tres viviendas la base máxima anual de 6.000,00 € es conjunta (pág. 394)"
        )
      h.rentaHasta(h.valorBien, 25_000_000n, "valor del inmueble")
      return h.basePropia
        .hasta(h.partePagada(eur(300_000n)))
        .hasta(h.saldoBase)
        .porcentaje(1500n)
    },

    // Págs. 396-398: el máximo de tres viviendas no cuenta la habitual, que `viviendasEnTitularidad`
    // incluye.
    galicia_arrendamiento_viviendas_vacias: (h) => {
      const viviendas = h.viviendasEnTitularidad(h.cuotas.length)
      if (viviendas === 4)
        h.declarar(
          "con cuatro viviendas solo hay derecho si una es la habitual, y la solicitud no lo dice (pág. 397)"
        )
      return h.porViviendaVacia(50_000n, 4)
    },

    // Págs. 399-402: el gasto que paga el contribuyente por cada alumno. La solicitud afirma la renta
    // familiar de 2024 y que las facturas son del segundo semestre.
    galicia_libros_texto_material_escolar: (h) => {
      const hijos = h.personas.map((p) => ({
        titulares: p.titulares,
        ...p.bases("libros", "material", "deportivo"),
      }))
      const deportivo = suma(hijos.map((p) => p.deportivo))
      const material = suma(hijos.map((p) => p.material)).mas(
        deportivo.hasta(eur(15_000n))
      )
      if (
        hijos.length > 1 &&
        (deportivo.compara(eur(15_000n)) > 0 ||
          material.compara(eur(30_000n)) > 0)
      )
        h.declarar(
          "la norma no dice si los límites de gasto de 300,00 € en material escolar y de 150,00 € en el deportivo son por descendiente o por declaración, y entre todos los pasan (pág. 400)"
        )
      return suma(
        hijos.map((p) =>
          p.libros
            .mas(
              p.material
                .mas(p.deportivo.hasta(eur(15_000n)))
                .hasta(eur(30_000n))
            )
            .porcentaje(1500n)
            .hasta(eur(10_500n).entre(p.titulares))
        )
      )
    },
  },
  incompatibles: [
    {
      fichas: ["galicia_familias_dos_hijos", "galicia_familia_numerosa"],
      motivo:
        "Galicia: familias con dos hijos e hijas es incompatible con familia numerosa (Manual Renta 2025, págs. 366-368).",
    },
    {
      fichas: [
        "galicia_inversion_entidades_nuevas_reciente_creacion",
        "galicia_inversion_entidades_nuevas_financiacion",
        "galicia_inversion_mab",
        "galicia_inversion_empresas_agrarias",
        "galicia_inversion_proyectos_especial_interes",
      ],
      motivo:
        "Galicia: las deducciones por inversión en entidades nuevas, su financiación, el mercado alternativo, las empresas agrarias y los proyectos de especial interés son incompatibles para las mismas inversiones (Manual Renta 2025, págs. 376-393).",
      mismoHecho: siempre,
    },
    {
      fichas: [
        "galicia_climatizacion_agua_caliente_renovables",
        "galicia_obras_eficiencia_energetica",
        "galicia_aldeas_modelo",
      ],
      motivo:
        "Galicia: climatización con renovables, eficiencia energética y aldeas modelo son incompatibles sobre las mismas cantidades invertidas (Manual Renta 2025, págs. 383, 389 y 391).",
      mismoHecho: siempre,
    },
  ],
}
