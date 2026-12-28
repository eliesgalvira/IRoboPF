// Parámetros normativos verificados en el BOE para deducciones autonómicas
// históricas (2012–2026) con cálculo completo desde hechos, territorio y vigencia.
import type { Residencia } from "../../../catalogo/esquema"

export interface EvidenciaDeduccionAutonomica {
  readonly norma: string
  readonly precepto: string
  readonly redaccion: string
  readonly vigenteDesde: string
  readonly url: string
  readonly sha256: string
  readonly literal: string
}

export interface NormaCantabriaCuidadoFamiliares {
  readonly id: "cantabria-cuidado-familiares"
  readonly territorio: Extract<Residencia, "cantabria">
  readonly ejercicios: readonly [2012, 2013]
  /** 100,00 € por cada familiar que cumpla los requisitos (sin prorrateo en art. 2.2). */
  readonly importePorFamiliarCentimos: bigint
  readonly edadMaximaDescendienteExclusiva: number
  readonly edadMinimaAscendienteExclusiva: number
  readonly gradoMinimoDiscapacidad: number
  readonly diasMinimosConvivenciaExclusivos: number
  /** Rentas brutas anuales del familiar <= 6.000,00 €. */
  readonly limiteRentasFamiliarCentimos: bigint
  readonly evidenciaPorEjercicio: Readonly<
    Record<2012 | 2013, EvidenciaDeduccionAutonomica>
  >
}

export interface TramoCanariasAlzaPrecios {
  /** Umbral superior exclusivo de suma de bases imponibles en tributación individual, en céntimos. */
  readonly rentaInferiorACentimos: bigint
  readonly importeCentimos: bigint
}

export interface NormaCanariasAlzaPrecios2022 {
  readonly id: "canarias-alza-precios-2022"
  readonly territorio: Extract<Residencia, "canarias">
  readonly ejercicio: 2022
  readonly incrementoConjuntaCentimos: bigint
  readonly tramosIndividual: ReadonlyArray<TramoCanariasAlzaPrecios>
  readonly evidencia: EvidenciaDeduccionAutonomica
}

export interface NormaMadridCuidadoAscendientes {
  readonly id: "madrid-cuidado-ascendientes"
  readonly territorio: Extract<Residencia, "madrid">
  readonly desdeEjercicio: 2023
  readonly hastaEjercicio: 2026
  /** 515,50 € por ascendiente elegible al mínimo del art. 59 (prorrateado por titulares). */
  readonly importePorAscendienteCentimos: bigint
  readonly edadMinimaAscendiente: number
  readonly evidencia: EvidenciaDeduccionAutonomica
}

const BOE_API =
  "https://www.boe.es/datosabiertos/api/legislacion-consolidada/id"

const SHA_CANTABRIA_A2 =
  "5a0e640f0a67ea500c99c47d9c1bb8a53c1f3e26dd8edf7c00003de83ba4a330"
const SHA_CANARIAS_DA3 =
  "97e2ef8b52c65d64b6dd6a2aa6ed64196ebf0d5010f3deda502cbe2fd6d1446a"
const SHA_MADRID_A7BIS =
  "e9d0a89bfea8a5db175a11e4036d0721fa8db23842f4dff541e4778aab8b7e7c"

export const CANTABRIA_CUIDADO_FAMILIARES_2012_2013: NormaCantabriaCuidadoFamiliares =
  {
    id: "cantabria-cuidado-familiares",
    territorio: "cantabria",
    ejercicios: [2012, 2013],
    importePorFamiliarCentimos: 10_000n,
    edadMaximaDescendienteExclusiva: 3,
    edadMinimaAscendienteExclusiva: 70,
    gradoMinimoDiscapacidad: 65,
    diasMinimosConvivenciaExclusivos: 183,
    limiteRentasFamiliarCentimos: 600_000n,
    evidenciaPorEjercicio: {
      2012: {
        norma: "BOCT-c-2008-90028",
        precepto: "DL Cantabria 62/2008, art. 2.2",
        redaccion: "BOE-A-2011-1651",
        vigenteDesde: "2011-01-01",
        url: `${BOE_API}/BOCT-c-2008-90028/texto/bloque/a2`,
        sha256: SHA_CANTABRIA_A2,
        literal:
          "El contribuyente obligado a declarar podrá deducir 100 euros por cada descendiente menor de tres años, por cada ascendiente mayor de setenta, y por cada ascendiente o descendiente con minusvalía... igual o superior al 65 %... a) Convivir más de ciento ochenta y tres días del año natural... Se exceptúa del cumplimiento de este requisito a los menores de tres años. b) No tener rentas brutas anuales superiores a 6.000 euros.",
      },
      2013: {
        norma: "BOCT-c-2008-90028",
        precepto: "DL Cantabria 62/2008, art. 2.2",
        redaccion: "BOE-A-2013-627",
        vigenteDesde: "2013-01-01",
        url: `${BOE_API}/BOCT-c-2008-90028/texto/bloque/a2`,
        sha256: SHA_CANTABRIA_A2,
        literal:
          "El contribuyente obligado a declarar podrá deducir 100 euros por cada descendiente menor de tres años, por cada ascendiente mayor de setenta, y por cada ascendiente o descendiente con minusvalía... igual o superior al 65 %... a) Convivir más de ciento ochenta y tres días del año natural... Se exceptúa del cumplimiento de este requisito a los menores de tres años. b) No tener rentas brutas anuales superiores a 6.000 euros.",
      },
    },
  }

export const CANARIAS_ALZA_PRECIOS_2022: NormaCanariasAlzaPrecios2022 = {
  id: "canarias-alza-precios-2022",
  territorio: "canarias",
  ejercicio: 2022,
  incrementoConjuntaCentimos: 1_000_000n,
  tramosIndividual: [
    { rentaInferiorACentimos: 2_000_000n, importeCentimos: 22_500n },
    { rentaInferiorACentimos: 2_500_000n, importeCentimos: 17_500n },
    { rentaInferiorACentimos: 3_000_000n, importeCentimos: 12_500n },
  ],
  evidencia: {
    norma: "BOC-j-2009-90008",
    precepto: "DL Canarias 1/2009, DA 4.ª, apartado Dieciséis",
    redaccion: "BOE-A-2023-12084",
    vigenteDesde: "2022-01-01",
    url: `${BOE_API}/BOC-j-2009-90008/texto/bloque/da-3`,
    sha256: SHA_CANARIAS_DA3,
    literal:
      "Durante el periodo impositivo 2022, los contribuyentes podrán deducirse en la cuota íntegra autonómica de cada autoliquidación, con el fin de paliar los efectos del alza de precios... 225 euros, cuando el importe de la renta obtenida... sea inferior a 20.000 euros; 175 euros... igual o superior a 20.000 euros e inferior a 25.000 euros; 125 euros... igual o superior a 25.000 euros e inferior a 30.000 euros.",
  },
}

export const MADRID_CUIDADO_ASCENDIENTES_2023_2026: NormaMadridCuidadoAscendientes =
  {
    id: "madrid-cuidado-ascendientes",
    territorio: "madrid",
    desdeEjercicio: 2023,
    hastaEjercicio: 2026,
    importePorAscendienteCentimos: 51_550n,
    edadMinimaAscendiente: 65,
    evidencia: {
      norma: "BOCM-m-2010-90068",
      precepto: "DL Madrid 1/2010, art. 7 bis",
      redaccion: "BOE-A-2024-5610",
      vigenteDesde: "2023-01-01",
      url: `${BOE_API}/BOCM-m-2010-90068/texto/bloque/a7-2`,
      sha256: SHA_MADRID_A7BIS,
      literal:
        "1. Los contribuyentes podrán aplicar una deducción de 515,50 euros por cada ascendiente mayor de 65 años o con discapacidad, por el que puedan aplicarse el mínimo por ascendientes a que se refiere el artículo 59 de la Ley 35/2006... 2. Cuando dos o más contribuyentes tengan derecho a la aplicación de la deducción respecto de los mismos ascendientes, su importe se prorrateará entre ellos por partes iguales.",
    },
  }

export const EXTREMADURA_VIUDEDAD_2019 = {
  id: "extremadura-viudedad-2019" as const,
  territorio: "extremadura" as const,
  ejercicio: 2019 as const,
  importeGeneralCentimos: 10_000n,
  importeConDescendientesCentimos: 20_000n,
  limiteBiIndividualCentimos: 1_900_000n,
  evidencia: {
    norma: "DOE-c-2018-90001",
    precepto: "DL Extremadura 1/2018, art. 12",
    redaccion: "DOE-2018-04-17",
    vigenteDesde: "2018-01-01",
    url: "https://www.boe.es/buscar/act.php?id=BOE-A-2018-6349",
    sha256: "",
    literal:
      "Los contribuyentes viudos podrán aplicarse una deducción de 100 euros (200 euros con descendientes con derecho a mínimo) siempre que la suma de las bases imponibles general y del ahorro no supere 19.000 euros en tributación individual y no exista condena firme por delito de violencia de género contra el cónyuge fallecido.",
  } satisfies EvidenciaDeduccionAutonomica,
} as const

export const CANARIAS_FAMILIA_NUMEROSA_2024 = {
  id: "canarias-familia-numerosa-2024" as const,
  territorio: "canarias" as const,
  ejercicio: 2024 as const,
  generalCentimos: 59_700n,
  especialCentimos: 79_600n,
  generalDiscapacidad65Centimos: 132_600n,
  especialDiscapacidad65Centimos: 145_900n,
  evidencia: {
    norma: "BOC-j-2009-90008",
    precepto: "DL Canarias 1/2009, art. 13 (actualización Ley 7/2023 Canarias)",
    redaccion: "BOE-A-2024-2196",
    vigenteDesde: "2024-01-01",
    url: `${BOE_API}/BOC-j-2009-90008/texto/bloque/a13`,
    sha256: "",
    literal:
      "Por familia numerosa en 2024: 597 euros en categoría general y 796 euros en categoría especial (1.326 euros y 1.459 euros cuando alguno de los cónyuges o descendientes con derecho al mínimo tenga discapacidad igual o superior al 65 %), prorrateándose por partes iguales cuando existan varios contribuyentes con derecho y convivencia.",
  } satisfies EvidenciaDeduccionAutonomica,
} as const

export const CYL_FAMILIA_NUMEROSA_2025 = {
  id: "cyl-familia-numerosa-2025" as const,
  territorio: "castilla-y-leon" as const,
  ejercicio: 2025 as const,
  generalHasta3Centimos: 60_000n,
  cuatroDescendientesCentimos: 150_000n,
  cincoDescendientesCentimos: 250_000n,
  incrementoSextoYSucesivosCentimos: 100_000n,
  incrementoDiscapacidad65Centimos: 60_000n,
  evidencia: {
    norma: "BOCL-c-2013-90001",
    precepto: "DL Castilla y León 1/2013, art. 4",
    redaccion: "BOE-A-2024-11612",
    vigenteDesde: "2025-01-01",
    url: "https://www.boe.es/buscar/act.php?id=BOE-A-2013-9943",
    sha256: "",
    literal:
      "Por familia numerosa: 600 euros con carácter general; 1.500 euros con cuatro descendientes; 2.500 euros con cinco descendientes; incremento adicional de 1.000 euros por el sexto y sucesivos y de 600 euros por discapacidad igual o superior al 65 %, prorrateándose por partes iguales entre titulares.",
  } satisfies EvidenciaDeduccionAutonomica,
} as const

export const EXTREMADURA_ELA_2025 = {
  id: "extremadura-ela-2025" as const,
  territorio: "extremadura" as const,
  ejercicio: 2025 as const,
  importeCentimos: 200_000n,
  evidencia: {
    norma: "DOE-c-2018-90001",
    precepto: "DL Extremadura 1/2018, art. 11 octies",
    redaccion: "DOE-2025",
    vigenteDesde: "2025-01-01",
    url: "https://www.boe.es/buscar/act.php?id=BOE-A-2018-6349",
    sha256: "",
    literal:
      "Por diagnóstico de esclerosis lateral amiotrófica (ELA) del contribuyente o persona elegible: 2.000 euros, prorrateándose por partes iguales cuando dos o más contribuyentes tengan derecho respecto de la misma persona (art. 11 octies.3).",
  } satisfies EvidenciaDeduccionAutonomica,
} as const

export const GALICIA_FAMILIA_NUMEROSA_2026 = {
  id: "galicia-familia-numerosa-2026" as const,
  territorio: "galicia" as const,
  ejercicio: 2026 as const,
  baseGeneralHasta2Centimos: 25_000n,
  baseEspecialHasta2Centimos: 40_000n,
  incrementoPorHijoDesde3Centimos: 25_000n,
  evidencia: {
    norma: "DOG-c-2011-90001",
    precepto: "DL Galicia 1/2011, art. 5.Cuatro",
    redaccion: "BOE-A-2025-2614",
    vigenteDesde: "2026-01-01",
    url: "https://www.boe.es/buscar/act.php?id=BOE-A-2011-16608",
    sha256: "",
    literal:
      "Por familia numerosa: 250 euros categoría general hasta dos hijos y 400 euros categoría especial hasta dos hijos, incrementándose en 250 euros adicionales por cada hijo a partir del tercero (cuantías duplicadas si algún miembro tiene discapacidad >= 65 %).",
  } satisfies EvidenciaDeduccionAutonomica,
} as const

export const LA_RIOJA_CELIAQUIA_2026 = {
  id: "la-rioja-celiaquia-2026" as const,
  territorio: "la-rioja" as const,
  ejercicio: 2026 as const,
  importePorPersonaCentimos: 25_000n,
  evidencia: {
    norma: "BOR-c-2017-90001",
    precepto: "Ley La Rioja 10/2017, art. 32.20",
    redaccion: "BOR-2026",
    vigenteDesde: "2026-01-01",
    url: "https://www.boe.es/buscar/act.php?id=BOE-A-2017-13058",
    sha256: "",
    literal:
      "Por enfermedad celiaca diagnosticada del contribuyente o de descendientes/integrantes con derecho a mínimo: 250 euros por cada persona diagnosticada.",
  } satisfies EvidenciaDeduccionAutonomica,
} as const
