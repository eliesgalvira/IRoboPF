// Parámetros del rendimiento neto en estimación directa (arts. 28–30 LIRPF,
// arts. 28–30 RIRPF) y de la exención sanitaria del IVA.
import {
  enBloqueConsolidado,
  enPublicacion,
  leer,
  pendiente,
} from "./construir-evidencia"
import {
  LIRPF,
  LIS_ARTICULO_12,
  LIVA_ARTICULO_20,
  LIVA_ARTICULO_94,
  ORDEN_AMORTIZACION_SIMPLIFICADA,
  RDL_43_2026,
  RIRPF,
} from "./ediciones"
import type { EvidenciaBoe } from "./evidencia"
import type { ParametroNormativo, SerieParametro } from "./parametro"

// ---------------------------------------------------------------------------
// Regla general: el rendimiento neto se determina por las normas del IS.

export const LIRPF_A28_REMISION_IS = enBloqueConsolidado({
  id: "lirpf.a28.2007.apartado-1",
  cita: "LIRPF art. 28.1",
  edicion: LIRPF,
  bloque: "a28",
  redaccion: "BOE-A-2006-20764",
  fechaVigencia: "2007-01-01",
  literal:
    "El rendimiento neto de las actividades económicas se determinará según las normas del Impuesto sobre Sociedades, sin perjuicio de las reglas especiales contenidas en este artículo, en el artículo 30 de esta Ley para la estimación directa",
})

// ---------------------------------------------------------------------------
// Provisiones y gastos de difícil justificación (estimación directa
// simplificada).

export const RIRPF_A30_2007 = enBloqueConsolidado({
  id: "rirpf.a30.2007.regla-2",
  cita: "RIRPF art. 30.2.ª (redacción original, RD 439/2007)",
  edicion: RIRPF,
  bloque: "a30",
  redaccion: "BOE-A-2007-6820",
  fechaVigencia: "2007-04-01",
  literal:
    "El conjunto de las provisiones deducibles y los gastos de difícil justificación se cuantificará aplicando el porcentaje del 5 por ciento sobre el rendimiento neto, excluido este concepto.",
})

export const RIRPF_A30_2015 = enBloqueConsolidado({
  id: "rirpf.a30.2015.regla-2",
  cita: "RIRPF art. 30.2.ª (RD 633/2015)",
  edicion: RIRPF,
  bloque: "a30",
  redaccion: "BOE-A-2015-7770",
  fechaVigencia: "2015-07-12",
  literal:
    "El conjunto de las provisiones deducibles y los gastos de difícil justificación se cuantificará aplicando el porcentaje del 5 por ciento sobre el rendimiento neto, excluido este concepto, sin que la cuantía resultante pueda superar 2.000 euros anuales. No obstante, no resultará de aplicación dicho porcentaje de deducción cuando el contribuyente opte por la aplicación de la reducción prevista en el artículo 26.1 de este Reglamento.",
})

const LIRPF_A30_2015_REGLA_4 = enBloqueConsolidado({
  id: "lirpf.a30.2015.regla-4",
  cita: "LIRPF art. 30.2.4.ª (Ley 26/2014)",
  edicion: LIRPF,
  bloque: "a30",
  redaccion: "BOE-A-2014-12327",
  fechaVigencia: "2015-01-01",
  literal:
    "La cuantía que con arreglo a dichas reglas especiales se determine para el conjunto de provisiones deducibles y gastos de difícil justificación no podrá ser superior a 2.000 euros anuales.",
})

const LIRPF_DA56 = enBloqueConsolidado({
  id: "lirpf.da56.2023",
  cita: "LIRPF DA 56.ª (Ley 31/2022, LPGE 2023)",
  edicion: LIRPF,
  bloque: "da-12",
  redaccion: "BOE-A-2022-22128",
  fechaVigencia: "2023-01-01",
  literal:
    "El porcentaje de deducción para el conjunto de las provisiones deducibles y los gastos de difícil justificación a que se refiere el artículo 30 del Reglamento del Impuesto sobre la Renta de las Personas Físicas será, durante el período impositivo 2023, del 7 por ciento.",
})

const DA67 = "«Disposición adicional sexagésima séptima."

export const RDL_43_2026_DA67_1 = enPublicacion({
  id: "rdl-43-2026.da67.apartado-1",
  cita: "RDL 43/2026, art. 2.Dos (LIRPF DA 67.ª.1)",
  edicion: RDL_43_2026,
  encabezado: DA67,
  literal:
    "se incrementarán para dicho periodo impositivo en 5 puntos porcentuales, sin que la cuantía resultante de su aplicación pueda superar 3.000 euros anuales.",
})

export const RDL_43_2026_DA67_3 = enPublicacion({
  id: "rdl-43-2026.da67.apartado-3",
  cita: "RDL 43/2026, art. 2.Dos (LIRPF DA 67.ª.3)",
  edicion: RDL_43_2026,
  encabezado: DA67,
  literal:
    "Lo establecido en los apartados anteriores se tendrá en cuenta para cuantificar el rendimiento neto a efectos del pago fraccionado correspondiente al cuarto trimestre de 2026.",
})

export const PORCENTAJE_DIFICIL_JUSTIFICACION: SerieParametro = {
  id: "ed-simplificada.dificil-justificacion.porcentaje",
  descripcion:
    "Porcentaje sobre el rendimiento neto previo positivo para provisiones y gastos de difícil justificación",
  tramos: [
    {
      id: "ed-simplificada.dificil-justificacion.porcentaje.2012-2014",
      unidad: "porcentaje",
      valor: "5",
      desde: 2012,
      hasta: 2014,
      operacion: "lectura",
      lecturas: [leer(RIRPF_A30_2007, "5")],
      provisional: false,
      fundamentoVigencia:
        "Redacción original del RIRPF, vigente hasta que el RD 633/2015 la sustituye para periodos iniciados desde el 1-1-2015.",
    },
    {
      id: "ed-simplificada.dificil-justificacion.porcentaje.2015-2022",
      unidad: "porcentaje",
      valor: "5",
      desde: 2015,
      hasta: 2022,
      operacion: "lectura",
      lecturas: [leer(RIRPF_A30_2015, "5")],
      provisional: false,
      fundamentoVigencia:
        "RD 633/2015, DF 2.ª.2: aplicable a los periodos impositivos iniciados desde el 1 de enero de 2015.",
    },
    {
      id: "ed-simplificada.dificil-justificacion.porcentaje.2023",
      unidad: "porcentaje",
      valor: "7",
      desde: 2023,
      hasta: 2023,
      operacion: "lectura",
      lecturas: [leer(LIRPF_DA56, "7")],
      provisional: false,
      fundamentoVigencia:
        "La DA 56.ª LIRPF limita el 7 % al periodo impositivo 2023.",
    },
    {
      id: "ed-simplificada.dificil-justificacion.porcentaje.2024-2025",
      unidad: "porcentaje",
      valor: "5",
      desde: 2024,
      hasta: 2025,
      operacion: "lectura",
      lecturas: [leer(RIRPF_A30_2015, "5")],
      provisional: false,
      fundamentoVigencia:
        "Agotada la DA 56.ª, rige de nuevo el art. 30.2.ª RIRPF (RD 633/2015).",
    },
    {
      id: "ed-simplificada.dificil-justificacion.porcentaje.2026",
      unidad: "porcentaje",
      valor: "10",
      desde: 2026,
      hasta: 2026,
      operacion: "suma",
      lecturas: [leer(RIRPF_A30_2015, "5"), leer(RDL_43_2026_DA67_1, "5")],
      provisional: true,
      fundamentoVigencia:
        "RDL 43/2026, art. 2.Dos: DA 67.ª LIRPF con efectos desde el 1 de enero de 2026; suma 5 puntos al 5 % del art. 30.2.ª RIRPF. En los pagos fraccionados solo se aplica al cuarto trimestre (DA 67.ª.3).",
    },
  ],
}

// Sin límite legal en 2012–2014: el art. 30.2.ª RIRPF original no lo fijaba.
export const LIMITE_DIFICIL_JUSTIFICACION: SerieParametro = {
  id: "ed-simplificada.dificil-justificacion.limite",
  descripcion:
    "Límite anual de provisiones y gastos de difícil justificación para el conjunto de actividades",
  ausenciaLegal: {
    desde: 2012,
    hasta: 2014,
    motivo:
      "El art. 30.2.ª RIRPF en su redacción original no fija límite; la Ley 26/2014 lo introduce con efectos desde el 1-1-2015.",
  },
  tramos: [
    {
      id: "ed-simplificada.dificil-justificacion.limite.2015-2025",
      unidad: "euros",
      valor: "2000",
      desde: 2015,
      hasta: 2025,
      operacion: "lectura",
      lecturas: [
        leer(LIRPF_A30_2015_REGLA_4, "2.000"),
        leer(RIRPF_A30_2015, "2.000"),
      ],
      provisional: false,
      fundamentoVigencia:
        "Ley 26/2014 (art. 30.2.4.ª LIRPF) con efectos desde el 1-1-2015; la regla no cambia en las redacciones de 2016 y 2018.",
    },
    {
      id: "ed-simplificada.dificil-justificacion.limite.2026",
      unidad: "euros",
      valor: "3000",
      desde: 2026,
      hasta: 2026,
      operacion: "lectura",
      lecturas: [leer(RDL_43_2026_DA67_1, "3.000")],
      provisional: true,
      fundamentoVigencia:
        "RDL 43/2026, DA 67.ª.1 LIRPF, con efectos desde el 1 de enero de 2026.",
    },
  ],
}

// DA 67.ª.3: en 2026 los pagos fraccionados de los tres primeros trimestres
// siguen el art. 30.2.ª RIRPF; el incremento solo cuenta en el cuarto.
const V_PAGOS_2026 =
  "RDL 43/2026, DA 67.ª.3 LIRPF: el incremento solo se tiene en cuenta en el pago fraccionado del cuarto trimestre de 2026; los tres primeros aplican el art. 30.2.ª RIRPF (RD 633/2015)."

export const DIFICIL_JUSTIFICACION_PAGOS_2026_T1_T3 = {
  porcentaje: {
    id: "ed-simplificada.dificil-justificacion.pagos-2026-t1-t3.porcentaje",
    descripcion:
      "Porcentaje de difícil justificación en los pagos fraccionados del primer al tercer trimestre de 2026",
    tramos: [
      {
        id: "ed-simplificada.dificil-justificacion.pagos-2026-t1-t3.porcentaje.2026",
        unidad: "porcentaje",
        valor: "5",
        desde: 2026,
        hasta: 2026,
        operacion: "lectura",
        lecturas: [leer(RIRPF_A30_2015, "5")],
        provisional: true,
        fundamentoVigencia: V_PAGOS_2026,
      },
    ],
  },
  limite: {
    id: "ed-simplificada.dificil-justificacion.pagos-2026-t1-t3.limite",
    descripcion:
      "Límite de difícil justificación en los pagos fraccionados del primer al tercer trimestre de 2026",
    tramos: [
      {
        id: "ed-simplificada.dificil-justificacion.pagos-2026-t1-t3.limite.2026",
        unidad: "euros",
        valor: "2000",
        desde: 2026,
        hasta: 2026,
        operacion: "lectura",
        lecturas: [leer(RIRPF_A30_2015, "2.000")],
        provisional: true,
        fundamentoVigencia: V_PAGOS_2026,
      },
    ],
  },
} as const satisfies Readonly<Record<string, SerieParametro>>

// ---------------------------------------------------------------------------
// Gastos con límite propio (art. 30.2.5.ª LIRPF).

export const LIRPF_A30_2007_REGLA_5 = enBloqueConsolidado({
  id: "lirpf.a30.2007.regla-5",
  cita: "LIRPF art. 30.2.5.ª (redacción original)",
  edicion: LIRPF,
  bloque: "a30",
  redaccion: "BOE-A-2006-20764",
  fechaVigencia: "2007-01-01",
  literal:
    "El límite máximo de deducción será de 500 euros por cada una de las personas señaladas anteriormente.",
})

export const LIRPF_A30_2016_REGLA_5 = enBloqueConsolidado({
  id: "lirpf.a30.2016.regla-5",
  cita: "LIRPF art. 30.2.5.ª (Ley 48/2015)",
  edicion: LIRPF,
  bloque: "a30",
  redaccion: "BOE-A-2015-11644",
  fechaVigencia: "2016-01-01",
  literal:
    "El límite máximo de deducción será de 500 euros por cada una de las personas señaladas anteriormente o de 1.500 euros por cada una de ellas con discapacidad.",
})

export const LIRPF_A30_2018_REGLA_5 = enBloqueConsolidado({
  id: "lirpf.a30.2018.regla-5",
  cita: "LIRPF art. 30.2.5.ª a), b) y c) (Ley 6/2017)",
  edicion: LIRPF,
  bloque: "a30",
  redaccion: "BOE-A-2017-12207",
  fechaVigencia: "2018-01-01",
  literal:
    "los gastos de suministros de dicha vivienda, tales como agua, gas, electricidad, telefonía e Internet, en el porcentaje resultante de aplicar el 30 por ciento a la proporción existente entre los metros cuadrados de la vivienda destinados a la actividad respecto a su superficie total, salvo que se pruebe un porcentaje superior o inferior.",
})

export const LIRPF_A30_2018_MANUTENCION = enBloqueConsolidado({
  id: "lirpf.a30.2018.regla-5-c",
  cita: "LIRPF art. 30.2.5.ª c) (Ley 6/2017)",
  edicion: LIRPF,
  bloque: "a30",
  redaccion: "BOE-A-2017-12207",
  fechaVigencia: "2018-01-01",
  literal:
    "Los gastos de manutención del propio contribuyente incurridos en el desarrollo de la actividad económica, siempre que se produzcan en establecimientos de restauración y hostelería y se abonen utilizando cualquier medio electrónico de pago, con los límites cuantitativos establecidos reglamentariamente para las dietas y asignaciones para gastos normales de manutención de los trabajadores.",
})

const RIRPF_A9_PERNOCTA = enBloqueConsolidado({
  id: "rirpf.a9.2008.manutencion-pernocta",
  cita: "RIRPF art. 9.A.3.a).1.º (redacción de 19-11-2008)",
  edicion: RIRPF,
  bloque: "a9",
  redaccion: "BOE-A-2008-18548",
  fechaVigencia: "2008-11-19",
  literal:
    "Por gastos de manutención, 53,34 euros diarios, si corresponden a desplazamiento dentro del territorio español, o 91,35 euros diarios",
})

const RIRPF_A9_SIN_PERNOCTA = enBloqueConsolidado({
  id: "rirpf.a9.2008.manutencion-sin-pernocta",
  cita: "RIRPF art. 9.A.3.a).2.º (redacción de 19-11-2008)",
  edicion: RIRPF,
  bloque: "a9",
  redaccion: "BOE-A-2008-18548",
  fechaVigencia: "2008-11-19",
  literal:
    "las asignaciones para gastos de manutención que no excedan de 26,67 ó 48,08 euros diarios, según se trate de desplazamiento dentro del territorio español o al extranjero, respectivamente.",
})

const RIRPF_A9_2023_PERNOCTA = enBloqueConsolidado({
  id: "rirpf.a9.2023.manutencion-pernocta",
  cita: "RIRPF art. 9.A.3.a).1.º (redacción de 17-07-2023)",
  edicion: RIRPF,
  bloque: "a9",
  redaccion: "BOE-A-2023-16461",
  fechaVigencia: "2023-07-17",
  literal:
    "Por gastos de manutención, 53,34 euros diarios, si corresponden a desplazamiento dentro del territorio español, o 91,35 euros diarios",
})

const RIRPF_A9_2023_SIN_PERNOCTA = enBloqueConsolidado({
  id: "rirpf.a9.2023.manutencion-sin-pernocta",
  cita: "RIRPF art. 9.A.3.a).2.º (redacción de 17-07-2023)",
  edicion: RIRPF,
  bloque: "a9",
  redaccion: "BOE-A-2023-16461",
  fechaVigencia: "2023-07-17",
  literal:
    "las asignaciones para gastos de manutención que no excedan de 26,67 ó 48,08 euros diarios, según se trate de desplazamiento dentro del territorio español o al extranjero, respectivamente.",
})

const unico = (
  id: string,
  unidad: ParametroNormativo["unidad"],
  valor: string,
  desde: ParametroNormativo["desde"],
  hasta: ParametroNormativo["hasta"],
  lecturas: ParametroNormativo["lecturas"],
  fundamentoVigencia: string
): SerieParametro => ({
  id,
  descripcion: id,
  tramos: [
    {
      id: `${id}.${desde}-${hasta}`,
      unidad,
      valor,
      desde,
      hasta,
      operacion: "lectura",
      lecturas,
      provisional: hasta === 2026,
      fundamentoVigencia,
    },
  ],
})

export const SEGURO_ENFERMEDAD_LIMITE_GENERAL: SerieParametro = {
  id: "ed.seguro-enfermedad.limite-general",
  descripcion: "Límite por persona de primas de seguro de enfermedad",
  tramos: [
    {
      id: "ed.seguro-enfermedad.limite-general.2012-2015",
      unidad: "euros",
      valor: "500",
      desde: 2012,
      hasta: 2015,
      operacion: "lectura",
      lecturas: [leer(LIRPF_A30_2007_REGLA_5, "500")],
      provisional: false,
      fundamentoVigencia:
        "Texto original de la regla 5.ª, sin cambios hasta la Ley 48/2015 (efectos 1-1-2016).",
    },
    {
      id: "ed.seguro-enfermedad.limite-general.2016-2026",
      unidad: "euros",
      valor: "500",
      desde: 2016,
      hasta: 2026,
      operacion: "lectura",
      lecturas: [leer(LIRPF_A30_2016_REGLA_5, "500")],
      provisional: true,
      fundamentoVigencia:
        "Ley 48/2015, art. 60.1, con efectos desde el 1-1-2016; la Ley 6/2017 mantiene el texto en la letra a).",
    },
  ],
}

// Antes de 2016 no hay límite diferenciado: rige el general por persona.
export const SEGURO_ENFERMEDAD_LIMITE_DISCAPACIDAD: SerieParametro = {
  ...unico(
    "ed.seguro-enfermedad.limite-discapacidad",
    "euros",
    "1500",
    2016,
    2026,
    [leer(LIRPF_A30_2016_REGLA_5, "1.500")],
    "Ley 48/2015, art. 60.1, con efectos desde el 1-1-2016."
  ),
  ausenciaLegal: {
    desde: 2012,
    hasta: 2015,
    motivo:
      "La redacción original de la regla 5.ª no distingue a las personas con discapacidad; el límite de 1.500 euros entra con la Ley 48/2015 (efectos 1-1-2016).",
  },
}

export const SUMINISTROS_VIVIENDA_PORCENTAJE = unico(
  "ed.suministros-vivienda.porcentaje",
  "porcentaje",
  "30",
  2018,
  2026,
  [leer(LIRPF_A30_2018_REGLA_5, "30")],
  "Ley 6/2017, art. 11; entra en vigor el 1-1-2018 (DF 13.ª a)."
)

const manutencion = (
  id: string,
  valor: string,
  cifra: string,
  antes: EvidenciaBoe,
  despues: EvidenciaBoe
) =>
  unico(
    id,
    "euros",
    valor,
    2018,
    2026,
    [leer(antes, cifra), leer(despues, cifra)],
    "Gasto deducible desde el 1-1-2018 (Ley 6/2017) con los límites del art. 9.A.3 RIRPF, iguales en las redacciones de 2008 y 2023."
  )

export const MANUTENCION_LIMITES = {
  espanaSinPernocta: manutencion(
    "ed.manutencion.espana-sin-pernocta",
    "26.67",
    "26,67",
    RIRPF_A9_SIN_PERNOCTA,
    RIRPF_A9_2023_SIN_PERNOCTA
  ),
  extranjeroSinPernocta: manutencion(
    "ed.manutencion.extranjero-sin-pernocta",
    "48.08",
    "48,08",
    RIRPF_A9_SIN_PERNOCTA,
    RIRPF_A9_2023_SIN_PERNOCTA
  ),
  espanaConPernocta: manutencion(
    "ed.manutencion.espana-con-pernocta",
    "53.34",
    "53,34",
    RIRPF_A9_PERNOCTA,
    RIRPF_A9_2023_PERNOCTA
  ),
  extranjeroConPernocta: manutencion(
    "ed.manutencion.extranjero-con-pernocta",
    "91.35",
    "91,35",
    RIRPF_A9_PERNOCTA,
    RIRPF_A9_2023_PERNOCTA
  ),
} as const

// ---------------------------------------------------------------------------
// Amortización lineal en estimación directa simplificada.

export const RIRPF_A30_AMORTIZACION_2007 = enBloqueConsolidado({
  id: "rirpf.a30.2007.regla-1",
  cita: "RIRPF art. 30.1.ª (redacción original, RD 439/2007)",
  edicion: RIRPF,
  bloque: "a30",
  redaccion: "BOE-A-2007-6820",
  fechaVigencia: "2007-04-01",
  literal:
    "Las amortizaciones del inmovilizado material se practicarán de forma lineal, en función de la tabla de amortizaciones simplificada que se apruebe por el Ministro de Economía y Hacienda.",
})

export const RIRPF_A30_AMORTIZACION = enBloqueConsolidado({
  id: "rirpf.a30.2015.regla-1",
  cita: "RIRPF art. 30.1.ª (RD 633/2015)",
  edicion: RIRPF,
  bloque: "a30",
  redaccion: "BOE-A-2015-7770",
  fechaVigencia: "2015-07-12",
  literal:
    "Las amortizaciones del inmovilizado material se practicarán de forma lineal, en función de la tabla de amortizaciones simplificada que se apruebe por el Ministro de Hacienda y Administraciones Públicas.",
})

export const gruposAmortizacion = [
  "edificios",
  "instalaciones-mobiliario",
  "maquinaria",
  "elementos-transporte",
  "equipos-informaticos",
  "utiles-herramientas",
  "ganado-vacuno-porcino-ovino-caprino",
  "ganado-equino-frutales-no-citricos",
  "frutales-citricos-vinedos",
  "olivar",
] as const
export type GrupoAmortizacion = (typeof gruposAmortizacion)[number]

const FILAS_AMORTIZACION: Readonly<
  Record<
    GrupoAmortizacion,
    {
      readonly literal: string
      readonly coeficiente: string
      readonly periodo: string
    }
  >
> = {
  edificios: {
    literal: "1 | Edificios y otras construcciones | 3 | 68",
    coeficiente: "3",
    periodo: "68",
  },
  "instalaciones-mobiliario": {
    literal:
      "2 | Instalaciones, mobiliario, enseres y resto del inmovilizado material | 10 | 20",
    coeficiente: "10",
    periodo: "20",
  },
  maquinaria: {
    literal: "3 | Maquinaria | 12 | 18",
    coeficiente: "12",
    periodo: "18",
  },
  "elementos-transporte": {
    literal: "4 | Elementos de transporte | 16 | 14",
    coeficiente: "16",
    periodo: "14",
  },
  "equipos-informaticos": {
    literal:
      "5 | Equipos para tratamiento de la información y sistemas y programas informáticos | 26 | 10",
    coeficiente: "26",
    periodo: "10",
  },
  "utiles-herramientas": {
    literal: "6 | Útiles y herramientas | 30 | 8",
    coeficiente: "30",
    periodo: "8",
  },
  "ganado-vacuno-porcino-ovino-caprino": {
    literal: "7 | Ganado vacuno, porcino, ovino y caprino | 16 | 14",
    coeficiente: "16",
    periodo: "14",
  },
  "ganado-equino-frutales-no-citricos": {
    literal: "8 | Ganado equino y frutales no cítricos | 8 | 25",
    coeficiente: "8",
    periodo: "25",
  },
  "frutales-citricos-vinedos": {
    literal: "9 | Frutales cítricos y viñedos | 4 | 50",
    coeficiente: "4",
    periodo: "50",
  },
  olivar: {
    literal: "10 | Olivar | 2 | 100",
    coeficiente: "2",
    periodo: "100",
  },
}

export interface FilaAmortizacion {
  readonly evidencia: EvidenciaBoe
  readonly coeficienteMaximo: ParametroNormativo
  readonly periodoMaximo: ParametroNormativo
}

export const TABLA_AMORTIZACION_SIMPLIFICADA: Readonly<
  Record<GrupoAmortizacion, FilaAmortizacion>
> = Object.fromEntries(
  gruposAmortizacion.map((grupo, indice) => {
    const fila = FILAS_AMORTIZACION[grupo]
    const evidencia = enBloqueConsolidado({
      id: `orden-1998-03-27.tabla.grupo-${indice + 1}`,
      cita: `Orden de 27 de marzo de 1998, apartado primero, grupo ${indice + 1}`,
      edicion: ORDEN_AMORTIZACION_SIMPLIFICADA,
      bloque: "pr-2",
      redaccion: "BOE-A-1998-7200",
      fechaVigencia: "1998-03-28",
      literal: fila.literal,
      tabla: 1,
      fila: indice + 2,
    })
    const coeficienteMaximo: ParametroNormativo = {
      id: `ed-simplificada.amortizacion.${grupo}.coeficiente-maximo`,
      unidad: "porcentaje",
      valor: fila.coeficiente,
      desde: 2012,
      hasta: 2026,
      operacion: "lectura",
      lecturas: [leer(evidencia, fila.coeficiente, 2)],
      provisional: true,
      fundamentoVigencia:
        "La orden no tiene redacciones posteriores en la consolidación y el art. 30.1.ª RIRPF remite a ella en todo el periodo.",
    }
    const periodoMaximo: ParametroNormativo = {
      id: `ed-simplificada.amortizacion.${grupo}.periodo-maximo`,
      unidad: "anios",
      valor: fila.periodo,
      desde: 2012,
      hasta: 2026,
      operacion: "lectura",
      lecturas: [leer(evidencia, fila.periodo, 3)],
      provisional: true,
      fundamentoVigencia:
        "La orden no tiene redacciones posteriores en la consolidación y el art. 30.1.ª RIRPF remite a ella en todo el periodo.",
    }
    return [grupo, { evidencia, coeficienteMaximo, periodoMaximo }]
  })
) as Record<GrupoAmortizacion, FilaAmortizacion>

export const gruposAmortizacionNormal = [
  "edificios-industriales",
  "edificios-comerciales-servicios",
  "instalaciones-mobiliario",
  "maquinaria",
  "equipos-medicos",
  "elementos-transporte",
  "autocamiones",
  "utiles-herramientas",
  "equipos-electronicos",
  "equipos-informaticos",
  "sistemas-programas-informaticos",
  "otros-elementos",
] as const
export type GrupoAmortizacionNormal = (typeof gruposAmortizacionNormal)[number]

export type GrupoAmortizacionElemento =
  | GrupoAmortizacion
  | GrupoAmortizacionNormal

export const LIS_A12_AMORTIZACION = enBloqueConsolidado({
  id: "lis.a12.2015.apartado-1-a",
  cita: "LIS art. 12.1.a) (Ley 27/2014)",
  edicion: LIS_ARTICULO_12,
  bloque: "a12",
  redaccion: "BOE-A-2014-12328",
  fechaVigencia: "2015-01-01",
  literal:
    "a) Sea el resultado de aplicar los coeficientes de amortización lineal establecidos en la siguiente tabla:",
})

const FILAS_AMORTIZACION_NORMAL_IS: Readonly<
  Record<
    GrupoAmortizacionNormal,
    {
      readonly fila: number
      readonly literal: string
      readonly coeficiente: string
      readonly periodo: string
    }
  >
> = {
  "edificios-industriales": {
    fila: 13,
    literal: "Edificios industriales | 3% | 68",
    coeficiente: "3",
    periodo: "68",
  },
  "edificios-comerciales-servicios": {
    fila: 16,
    literal:
      "Edificios comerciales, administrativos, de servicios y viviendas | 2% | 100",
    coeficiente: "2",
    periodo: "100",
  },
  "instalaciones-mobiliario": {
    fila: 30,
    literal: "Mobiliario | 10% | 20",
    coeficiente: "10",
    periodo: "20",
  },
  maquinaria: {
    fila: 21,
    literal: "Maquinaria | 12% | 18",
    coeficiente: "12",
    periodo: "18",
  },
  "equipos-medicos": {
    fila: 22,
    literal: "Equipos médicos y asimilados | 15% | 14",
    coeficiente: "15",
    periodo: "14",
  },
  "elementos-transporte": {
    fila: 27,
    literal: "Elementos de transporte externo | 16% | 14",
    coeficiente: "16",
    periodo: "14",
  },
  autocamiones: {
    fila: 28,
    literal: "Autocamiones | 20% | 10",
    coeficiente: "20",
    periodo: "10",
  },
  "utiles-herramientas": {
    fila: 33,
    literal: "Útiles y herramientas | 25% | 8",
    coeficiente: "25",
    periodo: "8",
  },
  "equipos-electronicos": {
    fila: 37,
    literal: "Equipos electrónicos | 20% | 10",
    coeficiente: "20",
    periodo: "10",
  },
  "equipos-informaticos": {
    fila: 38,
    literal: "Equipos para procesos de información | 25% | 8",
    coeficiente: "25",
    periodo: "8",
  },
  "sistemas-programas-informaticos": {
    fila: 39,
    literal: "Sistemas y programas informáticos. | 33% | 6",
    coeficiente: "33",
    periodo: "6",
  },
  "otros-elementos": {
    fila: 41,
    literal: "Otros elementos | 10% | 20",
    coeficiente: "10",
    periodo: "20",
  },
}

export const TABLA_AMORTIZACION_NORMAL_IS: Readonly<
  Record<GrupoAmortizacionNormal, FilaAmortizacion>
> = Object.fromEntries(
  gruposAmortizacionNormal.map((grupo) => {
    const fila = FILAS_AMORTIZACION_NORMAL_IS[grupo]
    const evidencia = enBloqueConsolidado({
      id: `lis.a12.2015.tabla.${grupo}`,
      cita: `LIS art. 12.1.a), fila ${fila.fila}`,
      edicion: LIS_ARTICULO_12,
      bloque: "a12",
      redaccion: "BOE-A-2014-12328",
      fechaVigencia: "2015-01-01",
      literal: fila.literal,
      tabla: 1,
      fila: fila.fila,
    })
    const coeficienteMaximo: ParametroNormativo = {
      id: `ed-normal.amortizacion.${grupo}.coeficiente-maximo`,
      unidad: "porcentaje",
      valor: fila.coeficiente,
      desde: 2015,
      hasta: 2026,
      operacion: "lectura",
      lecturas: [leer(evidencia, fila.coeficiente, 1)],
      provisional: true,
      fundamentoVigencia:
        "Ley 27/2014 (art. 12.1.a), vigente para ejercicios iniciados desde el 1-1-2015; la redacción de la Ley 22/2015 mantiene intacta la tabla.",
    }
    const periodoMaximo: ParametroNormativo = {
      id: `ed-normal.amortizacion.${grupo}.periodo-maximo`,
      unidad: "anios",
      valor: fila.periodo,
      desde: 2015,
      hasta: 2026,
      operacion: "lectura",
      lecturas: [leer(evidencia, fila.periodo, 2)],
      provisional: true,
      fundamentoVigencia:
        "Ley 27/2014 (art. 12.1.a) y RIS art. 4.1: el período máximo fija el coeficiente lineal mínimo (100 / período máximo).",
    }
    return [grupo, { evidencia, coeficienteMaximo, periodoMaximo }]
  })
) as Record<GrupoAmortizacionNormal, FilaAmortizacion>

// ---------------------------------------------------------------------------
// IVA en actividades sanitarias exentas.

export const LIVA_EXENCION_SANITARIA = enBloqueConsolidado({
  id: "liva.a20.uno.3",
  cita: "LIVA art. 20.Uno.3.º",
  edicion: LIVA_ARTICULO_20,
  bloque: "a20",
  redaccion: "BOE-A-2011-9280",
  fechaVigencia: "2011-05-29",
  literal:
    "3.º La asistencia a personas físicas por profesionales médicos o sanitarios, cualquiera que sea la persona destinataria de dichos servicios.",
})

export const LIVA_SIN_DERECHO_A_DEDUCIR = enBloqueConsolidado({
  id: "liva.a94.uno.1.a",
  cita: "LIVA art. 94.Uno.1.º a)",
  edicion: LIVA_ARTICULO_94,
  bloque: "a94",
  redaccion: "BOE-A-1992-28740",
  fechaVigencia: "1993-01-01",
  literal:
    "a) Las entregas de bienes y prestaciones de servicios sujetas y no exentas del Impuesto sobre el Valor Añadido.",
})

export const IVA_SOPORTADO_MAYOR_GASTO = pendiente({
  id: "pendiente.iva-soportado-no-deducible-mayor-gasto",
  cita: "LIRPF art. 28.1 y LIS art. 10.3 (resultado contable); PGC, NRV 12.ª",
  motivo:
    "Que el IVA soportado no deducible forme parte del gasto es una norma de valoración contable a la que remite el art. 28 LIRPF; el PGC no está en la custodia.",
})

export const CUOTA_RETA_GASTO = pendiente({
  id: "pendiente.cuota-reta-gasto-deducible",
  cita: "LIRPF art. 28.1 (remisión a la LIS)",
  motivo:
    "La cuota del RETA del titular se deduce como gasto por la regla general del art. 28.1; no hay un literal específico localizado en la custodia.",
})

export const AMORTIZACION_PRORRATA_TEMPORAL = pendiente({
  id: "pendiente.amortizacion-prorrata-dias",
  cita: "Orden de 27-3-1998, apartado segundo (remisión al Reglamento del IS de 1997)",
  motivo:
    "El prorrateo por días de funcionamiento procede del Reglamento del IS al que remite la orden; ese texto no está en la custodia.",
})

export const DIFICIL_JUSTIFICACION_SIN_BASE_POSITIVA = pendiente({
  id: "pendiente.dificil-justificacion.base-no-positiva",
  cita: "RIRPF art. 30.2.ª («sobre el rendimiento neto, excluido este concepto»)",
  motivo:
    "El literal no precisa el signo de la base; con rendimiento previo nulo o negativo se toma 0, porque un porcentaje sobre una base negativa daría un gasto negativo.",
})

export const EVIDENCIAS_RENDIMIENTO: ReadonlyArray<EvidenciaBoe> = [
  LIRPF_A28_REMISION_IS,
  RIRPF_A30_2007,
  RIRPF_A30_2015,
  LIRPF_A30_2015_REGLA_4,
  LIRPF_DA56,
  RDL_43_2026_DA67_1,
  RDL_43_2026_DA67_3,
  LIRPF_A30_2007_REGLA_5,
  LIRPF_A30_2016_REGLA_5,
  LIRPF_A30_2018_REGLA_5,
  LIRPF_A30_2018_MANUTENCION,
  RIRPF_A9_PERNOCTA,
  RIRPF_A9_SIN_PERNOCTA,
  RIRPF_A9_2023_PERNOCTA,
  RIRPF_A9_2023_SIN_PERNOCTA,
  RIRPF_A30_AMORTIZACION_2007,
  RIRPF_A30_AMORTIZACION,
  ...Object.values(TABLA_AMORTIZACION_SIMPLIFICADA).map(
    (fila) => fila.evidencia
  ),
  LIS_A12_AMORTIZACION,
  ...Object.values(TABLA_AMORTIZACION_NORMAL_IS).map((fila) => fila.evidencia),
  LIVA_EXENCION_SANITARIA,
  LIVA_SIN_DERECHO_A_DEDUCIR,
]

export const FUNDAMENTOS_PENDIENTES_RENDIMIENTO = [
  IVA_SOPORTADO_MAYOR_GASTO,
  CUOTA_RETA_GASTO,
  AMORTIZACION_PRORRATA_TEMPORAL,
  DIFICIL_JUSTIFICACION_SIN_BASE_POSITIVA,
]

export const SERIES_RENDIMIENTO: ReadonlyArray<SerieParametro> = [
  PORCENTAJE_DIFICIL_JUSTIFICACION,
  LIMITE_DIFICIL_JUSTIFICACION,
  DIFICIL_JUSTIFICACION_PAGOS_2026_T1_T3.porcentaje,
  DIFICIL_JUSTIFICACION_PAGOS_2026_T1_T3.limite,
  SEGURO_ENFERMEDAD_LIMITE_GENERAL,
  SEGURO_ENFERMEDAD_LIMITE_DISCAPACIDAD,
  SUMINISTROS_VIVIENDA_PORCENTAJE,
  ...Object.values(MANUTENCION_LIMITES),
]
