// Parámetros del RETA: base elegida (2022) y cotización por ingresos reales
// (2023–2026, RDL 13/2022). Las filas de las tablas de tramos son copia
// literal de las órdenes anuales de cotización.
import { enPublicacion, leer, pendiente } from "./construir-evidencia"
import {
  ORDEN_COTIZACION_2022,
  ORDEN_COTIZACION_2023,
  ORDEN_COTIZACION_2024,
  ORDEN_COTIZACION_2025,
  ORDEN_COTIZACION_2026,
  RDL_13_2022,
} from "./ediciones"
import type { EdicionBoe, EvidenciaBoe, EvidenciaId } from "./evidencia"
import type { ParametroNormativo } from "./parametro"

export type EjercicioIngresosReales = 2023 | 2024 | 2025 | 2026
export type EjercicioBaseElegida =
  | 2012
  | 2013
  | 2014
  | 2015
  | 2016
  | 2017
  | 2018
  | 2019
  | 2020
  | 2021
  | 2022
export type EjercicioBaseElegidaHistorico = Exclude<EjercicioBaseElegida, 2022>

export interface LimitesMensualesReta {
  readonly desdeMes: number
  readonly hastaMes: number
  readonly baseMinimaGeneral: string
  readonly baseMaximaGeneral: string
  readonly baseMinimaMayores48: string
  readonly baseMaximaMayores48: string
  /** Tipo específico del tramo cuando varía dentro del año (p. ej. 30,30 % en feb–ago 2021, RDL 2/2021 DT 4.ª). */
  readonly tipoConIt?: string
}

export interface CotizacionHistoricaReta {
  readonly norma: string
  readonly tramosMeses: ReadonlyArray<LimitesMensualesReta>
  /** Tipo obligatorio (2019-2021) o tipo con IT (2012-2018). */
  readonly tipoConIt: string
  /** Tipo sin IT (2012-2018); null en 2019-2021 por obligatoriedad (RDL 28/2018). */
  readonly tipoSinIt: string | null
  /**
   * Cotización adicional obligatoria del 0,10 % en 2012-2018 para financiar
   * riesgo durante el embarazo y lactancia cuando no se cubre AT/EP
   * (Orden ESS/184/2012 art. 15 y órdenes anuales 2013-2018); null desde 2019.
   */
  readonly tipoAdicionalSinAtEp: string | null
}

/**
 * Bases mínimas/máximas y tipos de cotización del RETA en el sistema de base
 * elegida para 2012-2021 (Órdenes anuales de cotización y Leyes de PGE).
 */
export const COTIZACION_HISTORICA_2012_2021: Readonly<
  Record<EjercicioBaseElegidaHistorico, CotizacionHistoricaReta>
> = {
  2012: {
    norma: "Orden ESS/184/2012 (BOE-A-2012-1770)",
    tramosMeses: [
      {
        desdeMes: 1,
        hastaMes: 12,
        baseMinimaGeneral: "850.20",
        baseMaximaGeneral: "3262.50",
        baseMinimaMayores48: "916.50",
        baseMaximaMayores48: "1870.50",
      },
    ],
    tipoConIt: "29.80",
    tipoSinIt: "26.50",
    tipoAdicionalSinAtEp: "0.10",
  },
  2013: {
    norma: "Ley 17/2012 (PGE 2013) y Orden ESS/56/2013 (BOE-A-2013-908)",
    tramosMeses: [
      {
        desdeMes: 1,
        hastaMes: 12,
        baseMinimaGeneral: "858.60",
        baseMaximaGeneral: "3425.70",
        baseMinimaMayores48: "925.80",
        baseMaximaMayores48: "1888.80",
      },
    ],
    tipoConIt: "29.80",
    tipoSinIt: "26.50",
    tipoAdicionalSinAtEp: "0.10",
  },
  2014: {
    norma: "Ley 22/2013 (PGE 2014) y Orden ESS/106/2014 (BOE-A-2014-1051)",
    tramosMeses: [
      {
        desdeMes: 1,
        hastaMes: 12,
        baseMinimaGeneral: "875.70",
        baseMaximaGeneral: "3597.00",
        baseMinimaMayores48: "944.40",
        baseMaximaMayores48: "1926.60",
      },
    ],
    tipoConIt: "29.80",
    tipoSinIt: "26.50",
    tipoAdicionalSinAtEp: "0.10",
  },
  2015: {
    norma: "Ley 36/2014 (PGE 2015) y Orden ESS/86/2015 (BOE-A-2015-847)",
    tramosMeses: [
      {
        desdeMes: 1,
        hastaMes: 12,
        baseMinimaGeneral: "884.40",
        baseMaximaGeneral: "3606.00",
        baseMinimaMayores48: "953.70",
        baseMaximaMayores48: "1945.80",
      },
    ],
    tipoConIt: "29.80",
    tipoSinIt: "26.50",
    tipoAdicionalSinAtEp: "0.10",
  },
  2016: {
    norma: "Ley 48/2015 (PGE 2016) y Orden ESS/70/2016 (BOE-A-2016-886)",
    tramosMeses: [
      {
        desdeMes: 1,
        hastaMes: 12,
        baseMinimaGeneral: "893.10",
        baseMaximaGeneral: "3642.00",
        baseMinimaMayores48: "963.30",
        baseMaximaMayores48: "1964.70",
      },
    ],
    tipoConIt: "29.80",
    tipoSinIt: "26.50",
    tipoAdicionalSinAtEp: "0.10",
  },
  2017: {
    norma: "Orden ESS/106/2017 (ene-jun) y Ley 3/2017 PGE 2017 (jul-dic)",
    tramosMeses: [
      {
        desdeMes: 1,
        hastaMes: 6,
        baseMinimaGeneral: "893.10",
        baseMaximaGeneral: "3751.20",
        baseMinimaMayores48: "963.30",
        baseMaximaMayores48: "1964.70",
      },
      {
        desdeMes: 7,
        hastaMes: 12,
        baseMinimaGeneral: "919.80",
        baseMaximaGeneral: "3751.20",
        baseMinimaMayores48: "992.10",
        baseMaximaMayores48: "2023.50",
      },
    ],
    tipoConIt: "29.80",
    tipoSinIt: "26.50",
    tipoAdicionalSinAtEp: "0.10",
  },
  2018: {
    norma: "Orden ESS/55/2018 (ene-jul) y Ley 6/2018 PGE 2018 (ago-dic)",
    tramosMeses: [
      {
        desdeMes: 1,
        hastaMes: 7,
        baseMinimaGeneral: "919.80",
        baseMaximaGeneral: "3751.20",
        baseMinimaMayores48: "992.10",
        baseMaximaMayores48: "2023.50",
      },
      {
        desdeMes: 8,
        hastaMes: 12,
        baseMinimaGeneral: "932.70",
        baseMaximaGeneral: "3803.70",
        baseMinimaMayores48: "1005.90",
        baseMaximaMayores48: "2052.00",
      },
    ],
    tipoConIt: "29.80",
    tipoSinIt: "26.50",
    tipoAdicionalSinAtEp: "0.10",
  },
  2019: {
    norma: "RDL 28/2018 y Orden TMS/83/2019 (BOE-A-2019-1369)",
    tramosMeses: [
      {
        desdeMes: 1,
        hastaMes: 12,
        baseMinimaGeneral: "944.40",
        baseMaximaGeneral: "4070.10",
        baseMinimaMayores48: "1018.50",
        baseMaximaMayores48: "2077.80",
      },
    ],
    // 28,30 % CC + 0,90 % CP + 0,70 % cese + 0,10 % FP = 30,00 %
    tipoConIt: "30.00",
    tipoSinIt: null,
    tipoAdicionalSinAtEp: null,
  },
  2020: {
    norma: "RDL 28/2018 DT 2.ª y prórroga Orden TMS/83/2019",
    tramosMeses: [
      {
        desdeMes: 1,
        hastaMes: 12,
        baseMinimaGeneral: "944.40",
        baseMaximaGeneral: "4070.10",
        baseMinimaMayores48: "1018.50",
        baseMaximaMayores48: "2077.80",
      },
    ],
    // 28,30 % CC + 1,10 % CP + 0,80 % cese + 0,10 % FP = 30,30 %
    tipoConIt: "30.30",
    tipoSinIt: null,
    tipoAdicionalSinAtEp: null,
  },
  2021: {
    norma:
      "RDL 2/2021 DT 4.ª (feb–ago: 30,30 %) y Orden PCM/1353/2021 (ene y sep–dic: 30,60 %)",
    tramosMeses: [
      {
        desdeMes: 1,
        hastaMes: 1,
        baseMinimaGeneral: "944.40",
        baseMaximaGeneral: "4070.10",
        baseMinimaMayores48: "1018.50",
        baseMaximaMayores48: "2077.80",
        tipoConIt: "30.60",
      },
      {
        desdeMes: 2,
        hastaMes: 8,
        baseMinimaGeneral: "944.40",
        baseMaximaGeneral: "4070.10",
        baseMinimaMayores48: "1018.50",
        baseMaximaMayores48: "2077.80",
        tipoConIt: "30.30",
      },
      {
        desdeMes: 9,
        hastaMes: 12,
        baseMinimaGeneral: "944.40",
        baseMaximaGeneral: "4070.10",
        baseMinimaMayores48: "1018.50",
        baseMaximaMayores48: "2077.80",
        tipoConIt: "30.60",
      },
    ],
    // 28,30 % CC + 1,30 % CP + 0,90 % cese + 0,10 % FP = 30,60 % (30,30 % en feb–ago por RDL 2/2021 DT 4.ª)
    tipoConIt: "30.60",
    tipoSinIt: null,
    tipoAdicionalSinAtEp: null,
  },
}

export interface ExtremoBase {
  readonly valor: string
  readonly incluido: boolean
}

export interface TramoReta {
  readonly tabla: "reducida" | "general"
  readonly tramo: number
  readonly desde: ExtremoBase | null
  readonly hasta: ExtremoBase | null
  readonly baseMinima: string
  readonly baseMaxima: string
  readonly evidencia: EvidenciaId
}

interface FilaTramo {
  readonly evidencia: EvidenciaBoe
  readonly tramo: TramoReta
}

const fila = (
  edicion: EdicionBoe,
  encabezado: string,
  numero: number,
  literal: string,
  tramo: Omit<TramoReta, "evidencia">
): FilaTramo => {
  const evidencia = enPublicacion({
    id: `${edicion.idOficial.toLowerCase()}.tramos.fila-${numero}`,
    cita: `${edicion.titulo}, ${encabezado.replace(/\.$/, "")}.1, tabla, fila ${numero}`,
    edicion,
    encabezado,
    literal,
    tabla: 1,
    fila: numero,
  })
  return { evidencia, tramo: { ...tramo, evidencia: evidencia.id } }
}

// 2023
const FILAS_2023: ReadonlyArray<FilaTramo> = [
  fila(
    ORDEN_COTIZACION_2023,
    "Artículo 16.",
    1,
    "Tabla reducida | Tramo 1 | <= 670 | 751,63 | 849,66",
    {
      tabla: "reducida",
      tramo: 1,
      desde: null,
      hasta: { valor: "670", incluido: true },
      baseMinima: "751.63",
      baseMaxima: "849.66",
    }
  ),
  fila(
    ORDEN_COTIZACION_2023,
    "Artículo 16.",
    2,
    "Tramo 2 | > 670 y <= 900 | 849,67 | 900",
    {
      tabla: "reducida",
      tramo: 2,
      desde: { valor: "670", incluido: false },
      hasta: { valor: "900", incluido: true },
      baseMinima: "849.67",
      baseMaxima: "900",
    }
  ),
  fila(
    ORDEN_COTIZACION_2023,
    "Artículo 16.",
    3,
    "Tramo 3 | > 900 y < 1.166,70 | 898,69 | 1.166,70",
    {
      tabla: "reducida",
      tramo: 3,
      desde: { valor: "900", incluido: false },
      hasta: { valor: "1166.7", incluido: false },
      baseMinima: "898.69",
      baseMaxima: "1166.7",
    }
  ),
  fila(
    ORDEN_COTIZACION_2023,
    "Artículo 16.",
    4,
    "Tabla general | Tramo 1 | >= 1.166,70 y <= 1.300 | 950,98 | 1.300",
    {
      tabla: "general",
      tramo: 1,
      desde: { valor: "1166.7", incluido: true },
      hasta: { valor: "1300", incluido: true },
      baseMinima: "950.98",
      baseMaxima: "1300",
    }
  ),
  fila(
    ORDEN_COTIZACION_2023,
    "Artículo 16.",
    5,
    "Tramo 2 | > 1.300 y <=1.500 | 960,78 | 1.500",
    {
      tabla: "general",
      tramo: 2,
      desde: { valor: "1300", incluido: false },
      hasta: { valor: "1500", incluido: true },
      baseMinima: "960.78",
      baseMaxima: "1500",
    }
  ),
  fila(
    ORDEN_COTIZACION_2023,
    "Artículo 16.",
    6,
    "Tramo 3 | > 1.500 y <=1.700 | 960,78 | 1.700",
    {
      tabla: "general",
      tramo: 3,
      desde: { valor: "1500", incluido: false },
      hasta: { valor: "1700", incluido: true },
      baseMinima: "960.78",
      baseMaxima: "1700",
    }
  ),
  fila(
    ORDEN_COTIZACION_2023,
    "Artículo 16.",
    7,
    "Tramo 4 | > 1.700 y <=1.850 | 1.013,07 | 1.850",
    {
      tabla: "general",
      tramo: 4,
      desde: { valor: "1700", incluido: false },
      hasta: { valor: "1850", incluido: true },
      baseMinima: "1013.07",
      baseMaxima: "1850",
    }
  ),
  fila(
    ORDEN_COTIZACION_2023,
    "Artículo 16.",
    8,
    "Tramo 5 | > 1.850 y <=2.030 | 1.029,41 | 2.030",
    {
      tabla: "general",
      tramo: 5,
      desde: { valor: "1850", incluido: false },
      hasta: { valor: "2030", incluido: true },
      baseMinima: "1029.41",
      baseMaxima: "2030",
    }
  ),
  fila(
    ORDEN_COTIZACION_2023,
    "Artículo 16.",
    9,
    "Tramo 6 | > 2.030 y <=2.330 | 1.045,75 | 2.330",
    {
      tabla: "general",
      tramo: 6,
      desde: { valor: "2030", incluido: false },
      hasta: { valor: "2330", incluido: true },
      baseMinima: "1045.75",
      baseMaxima: "2330",
    }
  ),
  fila(
    ORDEN_COTIZACION_2023,
    "Artículo 16.",
    10,
    "Tramo 7 | > 2.330 y <=2.760 | 1.078,43 | 2.760",
    {
      tabla: "general",
      tramo: 7,
      desde: { valor: "2330", incluido: false },
      hasta: { valor: "2760", incluido: true },
      baseMinima: "1078.43",
      baseMaxima: "2760",
    }
  ),
  fila(
    ORDEN_COTIZACION_2023,
    "Artículo 16.",
    11,
    "Tramo 8 | > 2.760 y <=3.190 | 1.143,79 | 3.190",
    {
      tabla: "general",
      tramo: 8,
      desde: { valor: "2760", incluido: false },
      hasta: { valor: "3190", incluido: true },
      baseMinima: "1143.79",
      baseMaxima: "3190",
    }
  ),
  fila(
    ORDEN_COTIZACION_2023,
    "Artículo 16.",
    12,
    "Tramo 9 | > 3.190 y <=3.620 | 1.209,15 | 3.620",
    {
      tabla: "general",
      tramo: 9,
      desde: { valor: "3190", incluido: false },
      hasta: { valor: "3620", incluido: true },
      baseMinima: "1209.15",
      baseMaxima: "3620",
    }
  ),
  fila(
    ORDEN_COTIZACION_2023,
    "Artículo 16.",
    13,
    "Tramo 10 | > 3.620 y <= 4.050 | 1.274,51 | 4.050",
    {
      tabla: "general",
      tramo: 10,
      desde: { valor: "3620", incluido: false },
      hasta: { valor: "4050", incluido: true },
      baseMinima: "1274.51",
      baseMaxima: "4050",
    }
  ),
  fila(
    ORDEN_COTIZACION_2023,
    "Artículo 16.",
    14,
    "Tramo 11 | > 4.050 y <=6.000 | 1.372,55 | 4.495,50",
    {
      tabla: "general",
      tramo: 11,
      desde: { valor: "4050", incluido: false },
      hasta: { valor: "6000", incluido: true },
      baseMinima: "1372.55",
      baseMaxima: "4495.5",
    }
  ),
  fila(
    ORDEN_COTIZACION_2023,
    "Artículo 16.",
    15,
    "Tramo 12 | > 6.000 | 1.633,99 | 4.495,50",
    {
      tabla: "general",
      tramo: 12,
      desde: { valor: "6000", incluido: false },
      hasta: null,
      baseMinima: "1633.99",
      baseMaxima: "4495.5",
    }
  ),
]
// 2024
const FILAS_2024: ReadonlyArray<FilaTramo> = [
  fila(
    ORDEN_COTIZACION_2024,
    "Artículo 16.",
    1,
    "Tabla reducida. | Tramo 1. | ≤670 | 735,29 | 816,98",
    {
      tabla: "reducida",
      tramo: 1,
      desde: null,
      hasta: { valor: "670", incluido: true },
      baseMinima: "735.29",
      baseMaxima: "816.98",
    }
  ),
  fila(
    ORDEN_COTIZACION_2024,
    "Artículo 16.",
    2,
    "Tramo 2. | >670 y ≤900 | 816,99 | 900",
    {
      tabla: "reducida",
      tramo: 2,
      desde: { valor: "670", incluido: false },
      hasta: { valor: "900", incluido: true },
      baseMinima: "816.99",
      baseMaxima: "900",
    }
  ),
  fila(
    ORDEN_COTIZACION_2024,
    "Artículo 16.",
    3,
    "Tramo 3. | >900 y <1.166,70 | 872,55 | 1.166,70",
    {
      tabla: "reducida",
      tramo: 3,
      desde: { valor: "900", incluido: false },
      hasta: { valor: "1166.7", incluido: false },
      baseMinima: "872.55",
      baseMaxima: "1166.7",
    }
  ),
  fila(
    ORDEN_COTIZACION_2024,
    "Artículo 16.",
    4,
    "Tabla general. | Tramo 1. | ≥1.166,70 y ≤1.300 | 950,98 | 1.300",
    {
      tabla: "general",
      tramo: 1,
      desde: { valor: "1166.7", incluido: true },
      hasta: { valor: "1300", incluido: true },
      baseMinima: "950.98",
      baseMaxima: "1300",
    }
  ),
  fila(
    ORDEN_COTIZACION_2024,
    "Artículo 16.",
    5,
    "Tramo 2. | >1.300 y ≤1.500 | 960,78 | 1.500",
    {
      tabla: "general",
      tramo: 2,
      desde: { valor: "1300", incluido: false },
      hasta: { valor: "1500", incluido: true },
      baseMinima: "960.78",
      baseMaxima: "1500",
    }
  ),
  fila(
    ORDEN_COTIZACION_2024,
    "Artículo 16.",
    6,
    "Tramo 3. | >1.500 y ≤1.700 | 960,78 | 1.700",
    {
      tabla: "general",
      tramo: 3,
      desde: { valor: "1500", incluido: false },
      hasta: { valor: "1700", incluido: true },
      baseMinima: "960.78",
      baseMaxima: "1700",
    }
  ),
  fila(
    ORDEN_COTIZACION_2024,
    "Artículo 16.",
    7,
    "Tramo 4. | >1.700 y ≤1.850 | 1.045,75 | 1.850",
    {
      tabla: "general",
      tramo: 4,
      desde: { valor: "1700", incluido: false },
      hasta: { valor: "1850", incluido: true },
      baseMinima: "1045.75",
      baseMaxima: "1850",
    }
  ),
  fila(
    ORDEN_COTIZACION_2024,
    "Artículo 16.",
    8,
    "Tramo5. | >1.850 y ≤2.030 | 1.062,09 | 2.030",
    {
      tabla: "general",
      tramo: 5,
      desde: { valor: "1850", incluido: false },
      hasta: { valor: "2030", incluido: true },
      baseMinima: "1062.09",
      baseMaxima: "2030",
    }
  ),
  fila(
    ORDEN_COTIZACION_2024,
    "Artículo 16.",
    9,
    "Tramo 6. | >2.030 y ≤2.330 | 1.078,43 | 2.330",
    {
      tabla: "general",
      tramo: 6,
      desde: { valor: "2030", incluido: false },
      hasta: { valor: "2330", incluido: true },
      baseMinima: "1078.43",
      baseMaxima: "2330",
    }
  ),
  fila(
    ORDEN_COTIZACION_2024,
    "Artículo 16.",
    10,
    "Tramo 7. | >2.330 y ≤2.760 | 1.111,11 | 2.760",
    {
      tabla: "general",
      tramo: 7,
      desde: { valor: "2330", incluido: false },
      hasta: { valor: "2760", incluido: true },
      baseMinima: "1111.11",
      baseMaxima: "2760",
    }
  ),
  fila(
    ORDEN_COTIZACION_2024,
    "Artículo 16.",
    11,
    "Tramo 8. | >2.760 y ≤3.190 | 1.176,47 | 3.190",
    {
      tabla: "general",
      tramo: 8,
      desde: { valor: "2760", incluido: false },
      hasta: { valor: "3190", incluido: true },
      baseMinima: "1176.47",
      baseMaxima: "3190",
    }
  ),
  fila(
    ORDEN_COTIZACION_2024,
    "Artículo 16.",
    12,
    "Tramo 9. | >3.190 y ≤3.620 | 1.241,83 | 3.620",
    {
      tabla: "general",
      tramo: 9,
      desde: { valor: "3190", incluido: false },
      hasta: { valor: "3620", incluido: true },
      baseMinima: "1241.83",
      baseMaxima: "3620",
    }
  ),
  fila(
    ORDEN_COTIZACION_2024,
    "Artículo 16.",
    13,
    "Tramo 10. | >3.620 y ≤4.050 | 1.307,19 | 4.050",
    {
      tabla: "general",
      tramo: 10,
      desde: { valor: "3620", incluido: false },
      hasta: { valor: "4050", incluido: true },
      baseMinima: "1307.19",
      baseMaxima: "4050",
    }
  ),
  fila(
    ORDEN_COTIZACION_2024,
    "Artículo 16.",
    14,
    "Tramo 11. | >4.050 y ≤6.000 | 1.454,25 | 4.720,50",
    {
      tabla: "general",
      tramo: 11,
      desde: { valor: "4050", incluido: false },
      hasta: { valor: "6000", incluido: true },
      baseMinima: "1454.25",
      baseMaxima: "4720.5",
    }
  ),
  fila(
    ORDEN_COTIZACION_2024,
    "Artículo 16.",
    15,
    " | Tramo 12. | >6.000 | 1.732,03 | 4.720,50",
    {
      tabla: "general",
      tramo: 12,
      desde: { valor: "6000", incluido: false },
      hasta: null,
      baseMinima: "1732.03",
      baseMaxima: "4720.5",
    }
  ),
]
// 2025
const FILAS_2025: ReadonlyArray<FilaTramo> = [
  fila(
    ORDEN_COTIZACION_2025,
    "Artículo 18.",
    1,
    "Tabla reducida | Tramo 1 | ≤ 670 | 653,59 | 718,94",
    {
      tabla: "reducida",
      tramo: 1,
      desde: null,
      hasta: { valor: "670", incluido: true },
      baseMinima: "653.59",
      baseMaxima: "718.94",
    }
  ),
  fila(
    ORDEN_COTIZACION_2025,
    "Artículo 18.",
    2,
    "Tramo 2 | > 670 y ≤ 900 | 718,95 | 900,00",
    {
      tabla: "reducida",
      tramo: 2,
      desde: { valor: "670", incluido: false },
      hasta: { valor: "900", incluido: true },
      baseMinima: "718.95",
      baseMaxima: "900",
    }
  ),
  fila(
    ORDEN_COTIZACION_2025,
    "Artículo 18.",
    3,
    "Tramo 3 | > 900 y < 1.166,70 | 849,67 | 1.166,70",
    {
      tabla: "reducida",
      tramo: 3,
      desde: { valor: "900", incluido: false },
      hasta: { valor: "1166.7", incluido: false },
      baseMinima: "849.67",
      baseMaxima: "1166.7",
    }
  ),
  fila(
    ORDEN_COTIZACION_2025,
    "Artículo 18.",
    4,
    "Tabla general | Tramo 1 | ≥ 1.166,70 y ≤ 1.300 | 950,98 | 1.300,00",
    {
      tabla: "general",
      tramo: 1,
      desde: { valor: "1166.7", incluido: true },
      hasta: { valor: "1300", incluido: true },
      baseMinima: "950.98",
      baseMaxima: "1300",
    }
  ),
  fila(
    ORDEN_COTIZACION_2025,
    "Artículo 18.",
    5,
    "Tramo 2 | > 1.300 y ≤ 1.500 | 960,78 | 1.500,00",
    {
      tabla: "general",
      tramo: 2,
      desde: { valor: "1300", incluido: false },
      hasta: { valor: "1500", incluido: true },
      baseMinima: "960.78",
      baseMaxima: "1500",
    }
  ),
  fila(
    ORDEN_COTIZACION_2025,
    "Artículo 18.",
    6,
    "Tramo 3 | > 1.500 y ≤ 1.700 | 960,78 | 1.700,00",
    {
      tabla: "general",
      tramo: 3,
      desde: { valor: "1500", incluido: false },
      hasta: { valor: "1700", incluido: true },
      baseMinima: "960.78",
      baseMaxima: "1700",
    }
  ),
  fila(
    ORDEN_COTIZACION_2025,
    "Artículo 18.",
    7,
    "Tramo 4 | > 1.700 y ≤ 1.850 | 1.143,79 | 1.850,00",
    {
      tabla: "general",
      tramo: 4,
      desde: { valor: "1700", incluido: false },
      hasta: { valor: "1850", incluido: true },
      baseMinima: "1143.79",
      baseMaxima: "1850",
    }
  ),
  fila(
    ORDEN_COTIZACION_2025,
    "Artículo 18.",
    8,
    "Tramo 5 | > 1.850 y ≤ 2.030 | 1.209,15 | 2.030,00",
    {
      tabla: "general",
      tramo: 5,
      desde: { valor: "1850", incluido: false },
      hasta: { valor: "2030", incluido: true },
      baseMinima: "1209.15",
      baseMaxima: "2030",
    }
  ),
  fila(
    ORDEN_COTIZACION_2025,
    "Artículo 18.",
    9,
    "Tramo 6 | > 2.030 y ≤ 2.330 | 1.274,51 | 2.330,00",
    {
      tabla: "general",
      tramo: 6,
      desde: { valor: "2030", incluido: false },
      hasta: { valor: "2330", incluido: true },
      baseMinima: "1274.51",
      baseMaxima: "2330",
    }
  ),
  fila(
    ORDEN_COTIZACION_2025,
    "Artículo 18.",
    10,
    "Tramo 7 | > 2.330 y ≤ 2.760 | 1.356,21 | 2.760,00",
    {
      tabla: "general",
      tramo: 7,
      desde: { valor: "2330", incluido: false },
      hasta: { valor: "2760", incluido: true },
      baseMinima: "1356.21",
      baseMaxima: "2760",
    }
  ),
  fila(
    ORDEN_COTIZACION_2025,
    "Artículo 18.",
    11,
    "Tramo 8 | > 2.760 y ≤ 3.190 | 1.437,91 | 3.190,00",
    {
      tabla: "general",
      tramo: 8,
      desde: { valor: "2760", incluido: false },
      hasta: { valor: "3190", incluido: true },
      baseMinima: "1437.91",
      baseMaxima: "3190",
    }
  ),
  fila(
    ORDEN_COTIZACION_2025,
    "Artículo 18.",
    12,
    "Tramo 9 | > 3.190 y ≤ 3.620 | 1.519,61 | 3.620,00",
    {
      tabla: "general",
      tramo: 9,
      desde: { valor: "3190", incluido: false },
      hasta: { valor: "3620", incluido: true },
      baseMinima: "1519.61",
      baseMaxima: "3620",
    }
  ),
  fila(
    ORDEN_COTIZACION_2025,
    "Artículo 18.",
    13,
    "Tramo 10 | > 3.620 y ≤ 4.050 | 1.601,31 | 4.050,00",
    {
      tabla: "general",
      tramo: 10,
      desde: { valor: "3620", incluido: false },
      hasta: { valor: "4050", incluido: true },
      baseMinima: "1601.31",
      baseMaxima: "4050",
    }
  ),
  fila(
    ORDEN_COTIZACION_2025,
    "Artículo 18.",
    14,
    "Tramo 11 | > 4.050 y ≤ 6.000 | 1.732,03 | 4.909,50",
    {
      tabla: "general",
      tramo: 11,
      desde: { valor: "4050", incluido: false },
      hasta: { valor: "6000", incluido: true },
      baseMinima: "1732.03",
      baseMaxima: "4909.5",
    }
  ),
  fila(
    ORDEN_COTIZACION_2025,
    "Artículo 18.",
    15,
    " | Tramo 12 | > 6.000 | 1.928,10 | 4.909,50",
    {
      tabla: "general",
      tramo: 12,
      desde: { valor: "6000", incluido: false },
      hasta: null,
      baseMinima: "1928.1",
      baseMaxima: "4909.5",
    }
  ),
]
// 2026
const FILAS_2026: ReadonlyArray<FilaTramo> = [
  fila(
    ORDEN_COTIZACION_2026,
    "Artículo 18.",
    1,
    "Tabla reducida. | Tramo 1 | ≤ 670 | 653,59 | 718,94",
    {
      tabla: "reducida",
      tramo: 1,
      desde: null,
      hasta: { valor: "670", incluido: true },
      baseMinima: "653.59",
      baseMaxima: "718.94",
    }
  ),
  fila(
    ORDEN_COTIZACION_2026,
    "Artículo 18.",
    2,
    "Tramo 2 | > 670 y ≤ 900 | 718,95 | 900,00",
    {
      tabla: "reducida",
      tramo: 2,
      desde: { valor: "670", incluido: false },
      hasta: { valor: "900", incluido: true },
      baseMinima: "718.95",
      baseMaxima: "900",
    }
  ),
  fila(
    ORDEN_COTIZACION_2026,
    "Artículo 18.",
    3,
    "Tramo 3 | > 900 y < 1.166,70 | 849,67 | 1.166,70",
    {
      tabla: "reducida",
      tramo: 3,
      desde: { valor: "900", incluido: false },
      hasta: { valor: "1166.7", incluido: false },
      baseMinima: "849.67",
      baseMaxima: "1166.7",
    }
  ),
  fila(
    ORDEN_COTIZACION_2026,
    "Artículo 18.",
    4,
    "Tabla general. | Tramo 1 | ≥ 1.166,70 y ≤ 1.300 | 950,98 | 1.300,00",
    {
      tabla: "general",
      tramo: 1,
      desde: { valor: "1166.7", incluido: true },
      hasta: { valor: "1300", incluido: true },
      baseMinima: "950.98",
      baseMaxima: "1300",
    }
  ),
  fila(
    ORDEN_COTIZACION_2026,
    "Artículo 18.",
    5,
    "Tramo 2 | > 1.300 y ≤ 1.500 | 960,78 | 1.500,00",
    {
      tabla: "general",
      tramo: 2,
      desde: { valor: "1300", incluido: false },
      hasta: { valor: "1500", incluido: true },
      baseMinima: "960.78",
      baseMaxima: "1500",
    }
  ),
  fila(
    ORDEN_COTIZACION_2026,
    "Artículo 18.",
    6,
    "Tramo 3 | > 1.500 y ≤ 1.700 | 960,78 | 1.700,00",
    {
      tabla: "general",
      tramo: 3,
      desde: { valor: "1500", incluido: false },
      hasta: { valor: "1700", incluido: true },
      baseMinima: "960.78",
      baseMaxima: "1700",
    }
  ),
  fila(
    ORDEN_COTIZACION_2026,
    "Artículo 18.",
    7,
    "Tramo 4 | > 1.700 y ≤ 1.850 | 1.143,79 | 1.850,00",
    {
      tabla: "general",
      tramo: 4,
      desde: { valor: "1700", incluido: false },
      hasta: { valor: "1850", incluido: true },
      baseMinima: "1143.79",
      baseMaxima: "1850",
    }
  ),
  fila(
    ORDEN_COTIZACION_2026,
    "Artículo 18.",
    8,
    "Tramo 5 | > 1.850 y ≤ 2.030 | 1.209,15 | 2.030,00",
    {
      tabla: "general",
      tramo: 5,
      desde: { valor: "1850", incluido: false },
      hasta: { valor: "2030", incluido: true },
      baseMinima: "1209.15",
      baseMaxima: "2030",
    }
  ),
  fila(
    ORDEN_COTIZACION_2026,
    "Artículo 18.",
    9,
    "Tramo 6 | > 2.030 y ≤ 2.330 | 1.274,51 | 2.330,00",
    {
      tabla: "general",
      tramo: 6,
      desde: { valor: "2030", incluido: false },
      hasta: { valor: "2330", incluido: true },
      baseMinima: "1274.51",
      baseMaxima: "2330",
    }
  ),
  fila(
    ORDEN_COTIZACION_2026,
    "Artículo 18.",
    10,
    "Tramo 7 | > 2.330 y ≤ 2.760 | 1.356,21 | 2.760,00",
    {
      tabla: "general",
      tramo: 7,
      desde: { valor: "2330", incluido: false },
      hasta: { valor: "2760", incluido: true },
      baseMinima: "1356.21",
      baseMaxima: "2760",
    }
  ),
  fila(
    ORDEN_COTIZACION_2026,
    "Artículo 18.",
    11,
    "Tramo 8 | > 2.760 y ≤ 3.190 | 1.437,91 | 3.190,00",
    {
      tabla: "general",
      tramo: 8,
      desde: { valor: "2760", incluido: false },
      hasta: { valor: "3190", incluido: true },
      baseMinima: "1437.91",
      baseMaxima: "3190",
    }
  ),
  fila(
    ORDEN_COTIZACION_2026,
    "Artículo 18.",
    12,
    "Tramo 9 | > 3.190 y ≤ 3.620 | 1.519,61 | 3.620,00",
    {
      tabla: "general",
      tramo: 9,
      desde: { valor: "3190", incluido: false },
      hasta: { valor: "3620", incluido: true },
      baseMinima: "1519.61",
      baseMaxima: "3620",
    }
  ),
  fila(
    ORDEN_COTIZACION_2026,
    "Artículo 18.",
    13,
    "Tramo 10 | > 3.620 y ≤ 4.050 | 1.601,31 | 4.050,00",
    {
      tabla: "general",
      tramo: 10,
      desde: { valor: "3620", incluido: false },
      hasta: { valor: "4050", incluido: true },
      baseMinima: "1601.31",
      baseMaxima: "4050",
    }
  ),
  fila(
    ORDEN_COTIZACION_2026,
    "Artículo 18.",
    14,
    "Tramo 11 | > 4.050 y ≤ 6.000 | 1.732,03 | 5.101,20",
    {
      tabla: "general",
      tramo: 11,
      desde: { valor: "4050", incluido: false },
      hasta: { valor: "6000", incluido: true },
      baseMinima: "1732.03",
      baseMaxima: "5101.2",
    }
  ),
  fila(
    ORDEN_COTIZACION_2026,
    "Artículo 18.",
    15,
    "Tramo 12 | > 6.000 | 1.928,10 | 5.101,20",
    {
      tabla: "general",
      tramo: 12,
      desde: { valor: "6000", incluido: false },
      hasta: null,
      baseMinima: "1928.1",
      baseMaxima: "5101.2",
    }
  ),
]

// ---------------------------------------------------------------------------
// Tipos por contingencia, 2022–2026.

interface FuentesTipos {
  readonly edicion: EdicionBoe
  readonly articuloBases: string
  readonly articuloCese: string
  readonly literalMei: string | null
  readonly cifraMei: string | null
  readonly valorMei: string | null
  readonly literalBaseMaxima: string
  readonly cifraBaseMaxima: string
  readonly valorBaseMaxima: string
}

const FUENTES_TIPOS: Readonly<
  Record<2022 | EjercicioIngresosReales, FuentesTipos>
> = {
  2022: {
    edicion: ORDEN_COTIZACION_2022,
    articuloBases: "Artículo 16.",
    articuloCese: "Artículo 34.",
    literalMei: null,
    cifraMei: null,
    valorMei: null,
    literalBaseMaxima:
      "b) Base máxima de cotización: 4.139,40 euros mensuales.",
    cifraBaseMaxima: "4.139,40",
    valorBaseMaxima: "4139.4",
  },
  2023: {
    edicion: ORDEN_COTIZACION_2023,
    articuloBases: "Artículo 16.",
    articuloCese: "Artículo 35.",
    literalMei:
      "Para el mecanismo de equidad intergeneracional, se aplicará el tipo del 0,6 por ciento sobre la base de cotización por contingencias comunes.",
    cifraMei: "0,6",
    valorMei: "0.6",
    literalBaseMaxima:
      "la base máxima de cotización será de 4.495,50 euros mensuales.",
    cifraBaseMaxima: "4.495,50",
    valorBaseMaxima: "4495.5",
  },
  2024: {
    edicion: ORDEN_COTIZACION_2024,
    articuloBases: "Artículo 16.",
    articuloCese: "Artículo 35.",
    literalMei:
      "Para el mecanismo de equidad intergeneracional, se aplicará el tipo del 0,70 por ciento sobre la base de cotización de contingencias comunes a cargo del trabajador por cuenta propia.",
    cifraMei: "0,70",
    valorMei: "0.7",
    literalBaseMaxima:
      "la base máxima de cotización será de 4.720,50 euros mensuales.",
    cifraBaseMaxima: "4.720,50",
    valorBaseMaxima: "4720.5",
  },
  2025: {
    edicion: ORDEN_COTIZACION_2025,
    articuloBases: "Artículo 18.",
    articuloCese: "Artículo 37.",
    literalMei:
      "Para el mecanismo de equidad intergeneracional, se aplicará el tipo del 0,80 por ciento sobre la base de cotización de contingencias comunes a cargo de la persona trabajadora autónoma.",
    cifraMei: "0,80",
    valorMei: "0.8",
    literalBaseMaxima:
      "la base máxima de cotización será de 4.909,50 euros mensuales.",
    cifraBaseMaxima: "4.909,50",
    valorBaseMaxima: "4909.5",
  },
  2026: {
    edicion: ORDEN_COTIZACION_2026,
    articuloBases: "Artículo 18.",
    articuloCese: "Artículo 37.",
    literalMei:
      "Para el mecanismo de equidad intergeneracional, se aplicará el tipo del 0,90 por ciento sobre la base de cotización de contingencias comunes a cargo de la persona trabajadora autónoma.",
    cifraMei: "0,90",
    valorMei: "0.9",
    literalBaseMaxima:
      "la base máxima de cotización será de 5.101,20 euros mensuales.",
    cifraBaseMaxima: "5.101,20",
    valorBaseMaxima: "5101.2",
  },
}

export interface TiposReta {
  readonly contingenciasComunes: ParametroNormativo
  readonly contingenciasProfesionales: ParametroNormativo
  readonly ceseActividad: ParametroNormativo
  readonly formacionProfesional: ParametroNormativo
  // `null` antes de 2023: el MEI no existía en el RETA.
  readonly mei: ParametroNormativo | null
  readonly baseMaxima: ParametroNormativo
}

const LITERAL_CC = "a) Para las contingencias comunes, el 28,30 por ciento."
const LITERAL_CP =
  "el 1,30 por ciento, del que el 0,66 por ciento corresponde a la contingencia de incapacidad temporal y el 0,64 por ciento, a las de incapacidad permanente y muerte y supervivencia."
const LITERAL_CESE =
  "a) En el Régimen Especial de la Seguridad Social de los Trabajadores por Cuenta Propia o Autónomos y en el Régimen Especial de la Seguridad Social de los Trabajadores del Mar, el 0,90 por ciento."
const LITERAL_FP =
  "el tipo de cotización por formación profesional en el Régimen Especial de la Seguridad Social de los Trabajadores por Cuenta Propia o Autónomos y en el Régimen Especial de la Seguridad Social de los Trabajadores del Mar será del 0,10 por ciento."

const tiposDe = (
  ejercicio: 2022 | EjercicioIngresosReales
): {
  readonly evidencias: ReadonlyArray<EvidenciaBoe>
  readonly tipos: TiposReta
} => {
  const fuentes = FUENTES_TIPOS[ejercicio]
  const { edicion } = fuentes
  const base = edicion.idOficial.toLowerCase()
  const cita = (encabezado: string, detalle: string) =>
    `${edicion.titulo}, ${encabezado.replace(/\.$/, "")} ${detalle}`
  const cc = enPublicacion({
    id: `${base}.reta.contingencias-comunes`,
    cita: cita(fuentes.articuloBases, "(contingencias comunes)"),
    edicion,
    encabezado: fuentes.articuloBases,
    literal: LITERAL_CC,
  })
  const cp = enPublicacion({
    id: `${base}.reta.contingencias-profesionales`,
    cita: cita(fuentes.articuloBases, "(contingencias profesionales)"),
    edicion,
    encabezado: fuentes.articuloBases,
    literal: LITERAL_CP,
  })
  const cese = enPublicacion({
    id: `${base}.reta.cese-actividad`,
    cita: cita(fuentes.articuloCese, "(cese de actividad)"),
    edicion,
    encabezado: fuentes.articuloCese,
    literal: LITERAL_CESE,
  })
  const fp = enPublicacion({
    id: `${base}.reta.formacion-profesional`,
    cita: cita(fuentes.articuloCese, "(formación profesional)"),
    edicion,
    encabezado: fuentes.articuloCese,
    literal: LITERAL_FP,
  })
  const maxima = enPublicacion({
    id: `${base}.reta.base-maxima`,
    cita: cita(fuentes.articuloBases, "(base máxima)"),
    edicion,
    encabezado: fuentes.articuloBases,
    literal: fuentes.literalBaseMaxima,
  })
  const mei =
    fuentes.literalMei === null
      ? null
      : enPublicacion({
          id: `${base}.reta.mei`,
          cita: cita(
            fuentes.articuloBases,
            "(mecanismo de equidad intergeneracional)"
          ),
          edicion,
          encabezado: fuentes.articuloBases,
          literal: fuentes.literalMei,
        })
  const parametro = (
    id: string,
    unidad: ParametroNormativo["unidad"],
    valor: string,
    evidencia: EvidenciaBoe,
    cifra: string
  ): ParametroNormativo => ({
    id: `reta.${ejercicio}.${id}`,
    unidad,
    valor,
    desde: ejercicio,
    hasta: ejercicio,
    operacion: "lectura",
    lecturas: [leer(evidencia, cifra)],
    provisional: ejercicio === 2026,
    fundamentoVigencia: `Orden anual de cotización con efectos desde el 1 de enero de ${ejercicio}.`,
  })
  return {
    evidencias: [cc, cp, cese, fp, maxima, ...(mei === null ? [] : [mei])],
    tipos: {
      contingenciasComunes: parametro(
        "tipo-cc",
        "porcentaje",
        "28.3",
        cc,
        "28,30"
      ),
      contingenciasProfesionales: parametro(
        "tipo-cp",
        "porcentaje",
        "1.3",
        cp,
        "1,30"
      ),
      ceseActividad: parametro("tipo-cese", "porcentaje", "0.9", cese, "0,90"),
      formacionProfesional: parametro(
        "tipo-fp",
        "porcentaje",
        "0.1",
        fp,
        "0,10"
      ),
      mei:
        mei === null || fuentes.cifraMei === null || fuentes.valorMei === null
          ? null
          : parametro(
              "tipo-mei",
              "porcentaje",
              fuentes.valorMei,
              mei,
              fuentes.cifraMei
            ),
      baseMaxima: parametro(
        "base-maxima",
        "euros-mes",
        fuentes.valorBaseMaxima,
        maxima,
        fuentes.cifraBaseMaxima
      ),
    },
  }
}

// ---------------------------------------------------------------------------
// 2022: base elegida dentro de los límites de la orden anual.

const ORDEN_2022 = ORDEN_COTIZACION_2022
const BASES_2022_GENERAL = enPublicacion({
  id: "boe-a-2022-5063.reta.base-minima",
  cita: "Orden PCM/244/2022, artículo 16.2.a (base mínima)",
  edicion: ORDEN_2022,
  encabezado: "Artículo 16.",
  literal: "a) Base mínima de cotización: 960,60 euros mensuales.",
})
const BASES_2022_MAYORES_48 = enPublicacion({
  id: "boe-a-2022-5063.reta.bases-48-o-mas",
  cita: "Orden PCM/244/2022, artículo 16.4 (48 o más años a 1 de enero)",
  edicion: ORDEN_2022,
  encabezado: "Artículo 16.",
  literal:
    "La base de cotización de los trabajadores autónomos que, a 1 de enero de 2022, tengan cumplida la edad de 48 o más años estará comprendida entre las cuantías de 1.035,90 y 2.113,20 euros mensuales",
})

const TIPOS_2022 = tiposDe(2022)

export interface CotizacionBaseElegida {
  readonly ejercicio: 2022
  readonly tipos: TiposReta
  readonly baseMinimaGeneral: ParametroNormativo
  readonly baseMinimaMayores48: ParametroNormativo
  readonly baseMaximaMayores48: ParametroNormativo
}

const parametro2022 = (
  id: string,
  valor: string,
  evidencia: EvidenciaBoe,
  cifra: string
): ParametroNormativo => ({
  id: `reta.2022.${id}`,
  unidad: "euros-mes",
  valor,
  desde: 2022,
  hasta: 2022,
  operacion: "lectura",
  lecturas: [leer(evidencia, cifra)],
  provisional: false,
  fundamentoVigencia:
    "Orden PCM/244/2022: bases a partir del 1 de enero de 2022.",
})

export const COTIZACION_2022: CotizacionBaseElegida = {
  ejercicio: 2022,
  tipos: TIPOS_2022.tipos,
  baseMinimaGeneral: parametro2022(
    "base-minima",
    "960.6",
    BASES_2022_GENERAL,
    "960,60"
  ),
  baseMinimaMayores48: parametro2022(
    "base-minima-48-o-mas",
    "1035.9",
    BASES_2022_MAYORES_48,
    "1.035,90"
  ),
  baseMaximaMayores48: parametro2022(
    "base-maxima-48-o-mas",
    "2113.2",
    BASES_2022_MAYORES_48,
    "2.113,20"
  ),
}

// ---------------------------------------------------------------------------
// 2023–2026: cotización por ingresos reales.

export interface CotizacionIngresosReales {
  readonly ejercicio: EjercicioIngresosReales
  readonly tramos: ReadonlyArray<TramoReta>
  readonly tipos: TiposReta
}

const FILAS: Readonly<
  Record<EjercicioIngresosReales, ReadonlyArray<FilaTramo>>
> = {
  2023: FILAS_2023,
  2024: FILAS_2024,
  2025: FILAS_2025,
  2026: FILAS_2026,
}

const TIPOS_INGRESOS_REALES = {
  2023: tiposDe(2023),
  2024: tiposDe(2024),
  2025: tiposDe(2025),
  2026: tiposDe(2026),
} as const

export const COTIZACION_INGRESOS_REALES: Readonly<
  Record<EjercicioIngresosReales, CotizacionIngresosReales>
> = {
  2023: {
    ejercicio: 2023,
    tramos: FILAS_2023.map((f) => f.tramo),
    tipos: TIPOS_INGRESOS_REALES[2023].tipos,
  },
  2024: {
    ejercicio: 2024,
    tramos: FILAS_2024.map((f) => f.tramo),
    tipos: TIPOS_INGRESOS_REALES[2024].tipos,
  },
  2025: {
    ejercicio: 2025,
    tramos: FILAS_2025.map((f) => f.tramo),
    tipos: TIPOS_INGRESOS_REALES[2025].tipos,
  },
  2026: {
    ejercicio: 2026,
    tramos: FILAS_2026.map((f) => f.tramo),
    tipos: TIPOS_INGRESOS_REALES[2026].tipos,
  },
}

// Art. 308 LGSS en la redacción del RDL 13/2022 (efectos 1-1-2023).
const ARTICULO_308 = "«Artículo 308."

export const RETA_RENDIMIENTO_COMPUTABLE = enPublicacion({
  id: "boe-a-2022-12482.art-308.rendimiento-computable",
  cita: "RDL 13/2022, art. primero (art. 308.1.c), regla 1.ª, LGSS)",
  edicion: RDL_13_2022,
  encabezado: ARTICULO_308,
  literal:
    "Para las actividades económicas que determinen el rendimiento neto por el método de estimación directa, el rendimiento computable será el rendimiento neto, incrementado en el importe de las cuotas de la Seguridad Social y aportaciones a mutualidades alternativas del titular de la actividad.",
})

export const RETA_DEDUCCION_GASTOS_GENERICOS = enPublicacion({
  id: "boe-a-2022-12482.art-308.gastos-genericos",
  cita: "RDL 13/2022, art. primero (art. 308.1.c), regla 2.ª, LGSS)",
  edicion: RDL_13_2022,
  encabezado: ARTICULO_308,
  literal:
    "A los rendimientos indicados en la regla anterior se les aplicará una deducción por gastos genéricos del 7 por ciento, salvo en el caso de las personas trabajadoras por cuenta propia o autónomas incluidos en este régimen especial al amparo de lo establecido en las letras b) y e) del artículo 305.2 de esta ley, en que la deducción será del 3 por ciento.",
})

export const RETA_DISTRIBUCION_PROPORCIONAL = enPublicacion({
  id: "boe-a-2022-12482.art-308.distribucion",
  cita: "RDL 13/2022, art. primero (art. 308.1.c), regla 3.ª, LGSS)",
  edicion: RDL_13_2022,
  encabezado: ARTICULO_308,
  literal:
    "Una vez fijado el importe de los rendimientos, se distribuirá proporcionalmente en el período a regularizar y se determinarán las bases de cotización mensuales definitivas",
})

export const RETA_REGULARIZACION = enPublicacion({
  id: "boe-a-2022-12482.art-308.regularizacion",
  cita: "RDL 13/2022, art. primero (art. 308.1.c), regla 4.ª, LGSS)",
  edicion: RDL_13_2022,
  encabezado: ARTICULO_308,
  literal:
    "Si la cotización provisional efectuada fuese inferior a la cuota correspondiente a la base mínima de cotización del tramo en el que estén comprendidos sus rendimientos, la persona trabajadora por cuenta propia o autónoma deberá ingresar la diferencia entre ambas cotizaciones",
})

export const RETA_DEVOLUCION = enPublicacion({
  id: "boe-a-2022-12482.art-308.devolucion",
  cita: "RDL 13/2022, art. primero (art. 308.1.c), regla 4.ª, párrafo segundo, LGSS)",
  edicion: RDL_13_2022,
  encabezado: ARTICULO_308,
  literal:
    "Si la cotización provisional efectuada fuese superior a la cuota correspondiente a la base máxima del tramo en el que estén comprendidos sus rendimientos, la Tesorería General de la Seguridad Social procederá a devolver de oficio la diferencia entre ambas cotizaciones",
})

const leerGenerica = (cifra: string) =>
  leer(RETA_DEDUCCION_GASTOS_GENERICOS, cifra)

export const RETA_PORCENTAJE_GASTOS_GENERICOS: Readonly<
  Record<"persona-fisica" | "societario", ParametroNormativo>
> = {
  "persona-fisica": {
    id: "reta.gastos-genericos.persona-fisica",
    unidad: "porcentaje",
    valor: "7",
    desde: 2023,
    hasta: 2026,
    operacion: "lectura",
    lecturas: [leerGenerica("7")],
    provisional: false,
    fundamentoVigencia:
      "RDL 13/2022, DF 5.ª: el nuevo sistema de cotización entra en vigor el 1 de enero de 2023.",
  },
  societario: {
    id: "reta.gastos-genericos.societario",
    unidad: "porcentaje",
    valor: "3",
    desde: 2023,
    hasta: 2026,
    operacion: "lectura",
    lecturas: [leerGenerica("3")],
    provisional: false,
    fundamentoVigencia:
      "RDL 13/2022, DF 5.ª: el nuevo sistema de cotización entra en vigor el 1 de enero de 2023.",
  },
}

// Reglas de método sin literal localizado en el BOE.
export const RETA_REDONDEO_CUOTA = pendiente({
  id: "pendiente.reta.redondeo-cuota",
  cita: "RD 2064/1995 (Reglamento general de cotización), redondeo de cuotas",
  motivo:
    "La cuota mensual se redondea al céntimo (mitad hacia arriba) sobre el tipo total; el reglamento de cotización no está en la custodia.",
})

export const RETA_MESES_COMPLETOS = pendiente({
  id: "pendiente.reta.meses-completos",
  cita: "RD 2064/1995, art. 46.2, reglas 3.ª b) y 5.ª d) (meses con alta parcial)",
  motivo:
    "Solo se modelan meses con todos sus días regularizables; el descuento proporcional de la base y de los límites del tramo en meses parciales no está modelado y el reglamento de cotización no está en la custodia.",
})

export const RETA_DIAS_REGULARIZABLES = pendiente({
  id: "pendiente.reta.dias-regularizables",
  cita: "RD 2064/1995, art. 46.2, reglas 1.ª, 2.ª, 3.ª y 5.ª (redacción del RD 504/2022 y del RD 665/2024)",
  motivo:
    "El rendimiento y la base provisional se dividen entre los días regularizables y se multiplican por 30; la base promedio se contrasta con el tramo antes de regularizar. Los promedios se redondean al céntimo (mitad hacia arriba). El reglamento de cotización no está en la custodia.",
})

export const EVIDENCIAS_RETA: ReadonlyArray<EvidenciaBoe> = [
  ...Object.values(FILAS).flatMap((filas) => filas.map((f) => f.evidencia)),
  ...TIPOS_2022.evidencias,
  ...Object.values(TIPOS_INGRESOS_REALES).flatMap((t) => t.evidencias),
  BASES_2022_GENERAL,
  BASES_2022_MAYORES_48,
  RETA_RENDIMIENTO_COMPUTABLE,
  RETA_DEDUCCION_GASTOS_GENERICOS,
  RETA_DISTRIBUCION_PROPORCIONAL,
  RETA_REGULARIZACION,
  RETA_DEVOLUCION,
]

export const RETA_HISTORICO_2012_2021 = pendiente({
  id: "pendiente.reta.historico-2012-2021",
  cita: "Órdenes de cotización RETA 2012-2021 (ESS/184/2012 a PCM/1353/2021) y RDL 28/2018",
  motivo:
    "Bases mínimas/máximas y tipos del RETA 2012-2021 tomados de las órdenes anuales y LPGE publicadas en el BOE, pendientes de incorporar sus XML íntegros a la custodia local.",
})

export const FUNDAMENTOS_PENDIENTES_RETA = [
  RETA_REDONDEO_CUOTA,
  RETA_MESES_COMPLETOS,
  RETA_DIAS_REGULARIZABLES,
  RETA_HISTORICO_2012_2021,
]
