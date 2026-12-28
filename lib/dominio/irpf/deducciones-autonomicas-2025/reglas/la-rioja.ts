import { type Comunidad2025, INVERSION_VIVIENDA_ESTATAL } from "../comunidad"
import { eur } from "../cuantia"
import { alguna, type Hechos, type Regla2025 } from "../hechos"

/** Bases liquidables: general (0500) hasta 18.030 € y del ahorro (0510) hasta 1.800 €. */
const LIMITE_GENERAL = 1_803_000n
const LIMITE_AHORRO = 180_000n
const rentaReducida = (h: Hechos): boolean =>
  h.blGeneral <= LIMITE_GENERAL && h.blAhorro <= LIMITE_AHORRO
const limiteDeRenta = (h: Hechos): void => {
  h.rentaHasta(h.blGeneral, LIMITE_GENERAL, "base liquidable general")
  h.rentaHasta(h.blAhorro, LIMITE_AHORRO, "base liquidable del ahorro")
}

const joven = (h: Hechos): void => {
  h.menorDe(36)
  limiteDeRenta(h)
}

const VIVIENDA = {
  municipios: "rioja_vivienda_habitual_pequenos_municipios",
  menores36: "rioja_inversion_vivienda_jovenes_menores_36",
  antigua: "rioja_adquisicion_construccion_vivienda_jovenes",
  rehabilitacion: "rioja_obras_rehabilitacion_vivienda_habitual",
  adecuacion: "rioja_adecuacion_vivienda_discapacidad",
}
const SEGUNDA_VIVIENDA = "rioja_segunda_vivienda_medio_rural"

/** Rehabilitación y adecuación comparten una base de 9.040 € (págs. 505 y 510). */
const baseDeObras = (h: Hechos) => {
  const maxima = eur(904_000n)
  h.baseCompartida(
    [VIVIENDA.rehabilitacion, VIVIENDA.adecuacion],
    maxima,
    "págs. 505 y 510"
  )
  return h.basePropia.hasta(maxima)
}

/** Vivienda de jóvenes y segunda vivienda comparten los 9.040 € menos la base estatal (págs. 507-508). */
const baseDeAdquisicion = (h: Hechos) => {
  const maxima = h.baseEstatalViviendaDisponible
  h.baseCompartida(
    [VIVIENDA.antigua, SEGUNDA_VIVIENDA],
    maxima,
    "págs. 507-508"
  )
  return h.basePropia.hasta(maxima)
}

/** Porcentaje de la base propia, o común, con un límite que se reparte con ella. */
const gastoRepartido =
  (tipo: bigint, tope: bigint): Regla2025 =>
  (h) =>
    h.base.porcentaje(tipo).hasta(eur(tope)).entre(h.titulares)

/** Contratos de la vivienda de los jóvenes emancipados: se reparten entre quienes tienen derecho. */
const contratoDeJovenes = (h: Hechos, tipo: bigint) => {
  joven(h)
  return h.base.porcentaje(tipo).entre(h.titulares)
}

export const laRioja: Comunidad2025 = {
  reglas: {
    // Págs. 481-482: cuentan todos los hijos del contribuyente.
    rioja_nacimiento_adopcion_hijos: (h) => {
      const multiple = h.partoMultiple(BigInt(h.personas.length))
      return h.repartida((p) =>
        p.porOrden([60_000n, 75_000n, 90_000n]).mas(eur(multiple ? 6_000n : 0n))
      )
    },

    // Págs. 482-483.
    [VIVIENDA.municipios]: (h) =>
      h.basePropia.hasta(eur(904_000n)).porcentaje(500n),

    // Págs. 484-486: escuela infantil o personal contratado, por menor de 3 años.
    rioja_escuelas_infantiles_pequenos_municipios: (h) => {
      limiteDeRenta(h)
      if (h.personasHasta(3).some((p) => p.edad === 3))
        h.declarar(
          "con 3 años el título de la ficha («de 0 a 3 años») y el requisito de convivir con el menor de tres años al devengo no coinciden (págs. 484-485)"
        )
      return h.repartida((p) => p.gastoHasta(3000n, 60_000n))
    },

    // Págs. 486-487: las estancias de 90 días o menos de distintos menores se suman y la escala se
    // aplica una vez a la suma.
    rioja_menor_acogimiento_guarda_adopcion: (h) => {
      const escala = (dias: bigint) =>
        eur(dias >= 183 ? 30_000n : dias > 90 ? 15_000n : 0n)
      const cortas = h.personas.map((p) => p.dias).filter((d) => d <= 90)
      const sumaCortas = cortas.reduce((a, b) => a + b, 0n)
      const hayLargas = cortas.length < h.personas.length
      if (
        cortas.length > 1 &&
        sumaCortas >= 90 &&
        (hayLargas || sumaCortas <= 90)
      )
        h.declarar(
          "las estancias cortas sumadas quedan en 90 días o se combinan con estancias largas: el Manual las suma aparte (pág. 487, ejemplo 3) y la Ley 10/2017, art. 32.4, solo suma cuando ninguna estancia pasa de 90 días"
        )
      return h
        .porPersona((p) => escala(p.dias))
        .mas(escala(sumaCortas))
        .entre(h.titulares)
    },

    // Págs. 488-489: por cada mes que cumple los requisitos.
    rioja_hijo_0_3_pequenos_municipios: (h) => {
      if (h.personasHasta(3).some((p) => p.edad === 3))
        h.declarar(
          "ni el art. 32.5 ni el Manual dicen si «de 0 a 3 años» incluye los meses desde que cumple los 3 (pág. 488)"
        )
      return h.repartida((p) => eur(10_000n).por(p.meses))
    },

    // Págs. 489-491.
    rioja_hijo_0_3_escolarizado: (h) => {
      limiteDeRenta(h)
      return h.repartida((p) => p.gastoHasta(2000n, 60_000n))
    },

    // Págs. 491-492: el segundo límite es el de la bicicleta de pedaleo asistido.
    rioja_vehiculos_electricos_nuevos: (h) => {
      if (h.unidades > 1n)
        h.declarar(
          "solo cabe un vehículo por persona y, con vehículos de las dos categorías, la declaración no pasa de 300 € (págs. 491-492)"
        )
      const pagado = h.basePropia
      h.rentaHasta(pagado.redondeada, 5_000_000n, "precio")
      return pagado
        .porcentaje(1500n)
        .hasta(eur(h.colectivo ? 22_500n : 30_000n))
    },

    // Págs. 494-496 y 496-498: `colectivoCualificado` es la familia monoparental. Con la circunstancia
    // solo parte del año, importe declarado.
    rioja_internet_jovenes_emancipados: (h) =>
      contratoDeJovenes(h, alguna(h.colectivo, h.municipio) ? 4000n : 3000n),
    rioja_luz_gas_jovenes_emancipados: (h) => {
      const rural = h.municipio ? 2000n : 1500n
      return contratoDeJovenes(h, h.colectivo ? 2500n : rural)
    },

    // Págs. 498-501: vivienda adquirida o rehabilitación iniciada después del 1-1-2013.
    [VIVIENDA.menores36]: (h) => {
      joven(h)
      return h.basePropia.hasta(eur(900_000n)).porcentaje(1500n)
    },

    // Págs. 501-502: dos con derecho por el mismo contrato se reparten deducción y límite.
    rioja_arrendamiento_menores_36: (h) => {
      joven(h)
      if (h.unidades > 1n)
        h.declarar(
          "cada contrato tiene su límite y la deducción total no pasa de 400 € (pág. 501)"
        )
      const [tipo, tope] = h.municipio ? [2000n, 40_000n] : [1000n, 30_000n]
      return h.base
        .menos(h.ayudas)
        .porcentaje(tipo)
        .hasta(eur(tope))
        .entre(h.titulares)
    },

    // Págs. 502-503.
    rioja_bicicletas_pedaleo_no_asistido: (h) => {
      if (h.unidades > 1n)
        h.declarar(
          "con varias bicicletas el límite de 50 € va por cada una y la solicitud trae un solo precio (pág. 503)"
        )
      return gastoRepartido(1500n, 5_000n)(h)
    },

    // Págs. 503-505: los tres porcentajes se excluyen entre sí.
    [VIVIENDA.rehabilitacion]: (h) =>
      baseDeObras(h).porcentaje(
        h.edad >= 36 ? 200n : rentaReducida(h) ? 700n : 500n
      ),

    // Págs. 505-507.
    [VIVIENDA.antigua]: (h) => {
      h.menorDe(36)
      return baseDeAdquisicion(h).porcentaje(rentaReducida(h) ? 500n : 300n)
    },

    // Págs. 507-508.
    [SEGUNDA_VIVIENDA]: (h) =>
      baseDeAdquisicion(h).porcentaje(800n).hasta(eur(45_076n)),

    // Págs. 509-510.
    [VIVIENDA.adecuacion]: (h) => {
      if (h.discapacidad._tag === "SinDiscapacidad")
        h.sinDerecho("contribuyente sin discapacidad")
      return baseDeObras(h).porcentaje(1500n)
    },

    // Págs. 510-515: el 15 % de las letras a y b, hasta 500 € entre las dos, o el 20 % de las letras d
    // y e, hasta 500 € cada una; las dos parejas son incompatibles.
    rioja_donaciones_fomento_mecenazgo: (h) => {
      const g = h.bases(
        "fomento_mecenazgo",
        "patrimonio_historico",
        "empresas_culturales",
        "bienes_autores"
      )
      const quince = g.fomento_mecenazgo.mas(g.patrimonio_historico)
      const veinte = g.empresas_culturales.mas(g.bienes_autores)
      const nada = eur(0n)
      if (quince.compara(nada) > 0 && veinte.compara(nada) > 0)
        h.exige(
          "elegir entre las letras a y b y las letras d y e del art. 32.14: son incompatibles"
        )
      const maximo = eur(50_000n)
      return quince
        .porcentaje(1500n)
        .hasta(maximo)
        .mas(g.empresas_culturales.porcentaje(2000n).hasta(maximo))
        .mas(g.bienes_autores.porcentaje(2000n).hasta(maximo))
        .hasta(h.cuota.porcentaje(3000n))
    },

    // Pág. 516.
    rioja_cantidades_patrimonio_historico: (h) =>
      h.basePropia.porcentaje(1500n).hasta(eur(50_000n)),

    // Págs. 516-517: 100 % si quien hace el ejercicio es mayor de 65 años o tiene discapacidad del
    // 33 %. Con gastos de las dos clases, importe declarado.
    rioja_ejercicio_fisico_deporte: (h) =>
      gastoRepartido(h.colectivo ? 10_000n : 3000n, 30_000n)(h),

    // Págs. 517-518.
    rioja_enfermos_ela: gastoRepartido(5000n, 200_000n),

    // Págs. 518-519.
    rioja_cuotas_organizaciones_profesionales_agrarias: (h) =>
      h.basePropia.hasta(eur(10_000n)),

    // Págs. 519-520: intereses netos de coberturas, con una base máxima por vivienda.
    rioja_paliar_subida_intereses_hipotecarios: (h) =>
      h.base.hasta(eur(500_000n)).porcentaje(1500n).entre(h.titulares),
  },
  incompatibles: [
    {
      fichas: ["rioja_paliar_subida_intereses_hipotecarios"],
      con: [
        INVERSION_VIVIENDA_ESTATAL,
        VIVIENDA.municipios,
        VIVIENDA.menores36,
      ],
      motivo:
        "La Rioja: la deducción para paliar la subida de intereses de préstamos de la vivienda habitual es incompatible con la de vivienda habitual en pequeños municipios, con la de jóvenes menores de 36 años y con la deducción estatal por inversión en vivienda habitual (Manual Renta 2025, págs. 483 y 520).",
    },
    {
      fichas: [VIVIENDA.menores36],
      con: [VIVIENDA.antigua, VIVIENDA.rehabilitacion],
      motivo:
        "La Rioja: los jóvenes que adquirieron o rehabilitaron su vivienda antes del 1 de enero de 2013 aplican el régimen transitorio en vez de la inversión en vivienda habitual de menores de 36 años (Manual Renta 2025, págs. 505 y 507).",
    },
    {
      fichas: ["rioja_arrendamiento_menores_36"],
      con: [INVERSION_VIVIENDA_ESTATAL, ...Object.values(VIVIENDA)],
      motivo:
        "La Rioja: el arrendamiento de vivienda habitual de menores de 36 años exige no tener derecho a deducción alguna por inversión en vivienda habitual en el mismo período (Manual Renta 2025, pág. 502).",
    },
  ],
}
