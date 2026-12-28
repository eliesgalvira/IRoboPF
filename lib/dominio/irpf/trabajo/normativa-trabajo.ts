import Decimal from "decimal.js"
import { Effect } from "effect"

import { CatalogoNormativo } from "../../../catalogo/catalogo-normativo"
import type {
  AplicacionId,
  DecimalCanonico,
  FechaCivil as FechaCatalogo,
  GastosTrabajoCatalogo,
  ReduccionPorTramosCatalogo,
  ReglaTrabajo,
  Residencia,
} from "../../../catalogo/esquema"
import { entradasTrabajoCatalogo } from "../../../catalogo/trabajo-catalogo"
import type { AnioFiscal } from "../../normativa/anio-fiscal"
import type {
  FechaCivil,
  ReferenciaNormativa,
  Referencias,
} from "./traza-normativa"

const LIRPF = "BOE-A-2006-20764"
const RIRPF = "BOE-A-2007-6820"
const LEY_26_2014 = "BOE-A-2014-12327"
const LEY_39_2010 = "BOE-A-2010-19703"
const LEY_6_2018 = "BOE-A-2018-9268"
const LEY_31_2022 = "BOE-A-2022-22128"
const RDL_4_2024 = "BOE-A-2024-12944"
const RD_633_2015 = "BOE-A-2015-7770"

const bloqueConsolidado = (norma: string, bloque: string) =>
  `https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/${norma}/texto/bloque/${bloque}`

// Huellas de los bloques consolidados, idénticas en la API del BOE el
// 19-12-2026 y en el corpus del corte normativo del 29-11-2026.
const SHA_A19 =
  "f09f8fa4e575527c9280bffdf36f0c92b2ce3b92a3f278417a028c096d637718"
const SHA_A20 =
  "469a1c780c6b8e30c55add1492312990309a6d133f17a2aa0bfa408a22bfb296"
const SHA_DA =
  "5e58f0192cced04b8901a17d970f51980f45c155acfa4388c03299d3c7f3c907"
const SHA_RIRPF_A10 =
  "deaeb99550fbf10c5946ea34cf63db6ac50ccc12005169f7c1c8e27d7e4b7deb"
const SHA_RIRPF_A11 =
  "c37305080501a1f968c27c36d0c00171191a1400139c6b524fb2df5e7e3d949c"
const SHA_DT_SEXTA =
  "911acf428f988ed4ac1538e2e7bd64a043988d3daf70bbf9bb384a2b4f5e8ba6"

const referencia = ({
  norma = LIRPF,
  bloque,
  cita,
  redaccion,
  vigenteDesde,
  desde,
  hasta,
  sha256,
  literal,
}: {
  readonly norma?: string
  readonly bloque: string
  readonly cita: string
  readonly redaccion: string
  readonly vigenteDesde: string
  readonly desde: AnioFiscal
  readonly hasta: AnioFiscal
  readonly sha256: string
  readonly literal: string
}): ReferenciaNormativa => ({
  norma,
  cita,
  bloque,
  redaccion,
  vigenteDesde,
  ejercicios: { desde, hasta },
  verificacion: {
    estado: "verificado_boe",
    url: bloqueConsolidado(norma, bloque),
    sha256,
    literal,
  },
})

// Art. 19.2 LIRPF. Las letras a) a e) no cambian entre 2007 y 2026; la
// letra f) la añade la Ley 26/2014 con efectos desde 2015.

const art19 = (
  apartado: string,
  literal: string,
  desde: AnioFiscal = 2012,
  hasta: AnioFiscal = 2026
) =>
  referencia({
    bloque: "a19",
    cita: `Ley 35/2006, art. 19.${apartado}`,
    redaccion: desde >= 2015 ? LEY_26_2014 : LIRPF,
    vigenteDesde: desde >= 2015 ? "2015-01-01" : "2007-01-01",
    desde,
    hasta,
    sha256: SHA_A19,
    literal,
  })

export const REFERENCIAS_GASTOS_TRABAJO = {
  integro: art19(
    "1",
    "1. El rendimiento neto del trabajo será el resultado de disminuir el rendimiento íntegro en el importe de los gastos deducibles."
  ),
  cotizaciones: art19(
    "2.a",
    "a) Las cotizaciones a la Seguridad Social o a mutualidades generales obligatorias de funcionarios."
  ),
  derechosPasivos: art19("2.b", "b) Las detracciones por derechos pasivos."),
  colegiosHuerfanos: art19(
    "2.c",
    "c) Las cotizaciones a los colegios de huérfanos o entidades similares."
  ),
  sindicatosYColegios: art19(
    "2.d",
    "d) Las cuotas satisfechas a sindicatos y colegios profesionales, cuando la colegiación tenga carácter obligatorio, en la parte que corresponda a los fines esenciales de estas instituciones, y con el límite que reglamentariamente se establezca."
  ),
  limiteColegios: referencia({
    norma: RIRPF,
    bloque: "a10",
    cita: "Real Decreto 439/2007, art. 10",
    redaccion: RIRPF,
    vigenteDesde: "2007-04-01",
    desde: 2012,
    hasta: 2026,
    sha256: SHA_RIRPF_A10,
    literal:
      "colegiación tenga carácter obligatorio para el desempeño del trabajo, en la parte que corresponda a los fines esenciales de estas instituciones, con el límite de 500 euros anuales.",
  }),
  defensaJuridica: art19(
    "2.e",
    "e) Los gastos de defensa jurídica derivados directamente de litigios suscitados en la relación del contribuyente con la persona de la que percibe los rendimientos, con el límite de 300 euros anuales."
  ),
  // La redacción original enumera «exclusivamente» las letras a) a e).
  sinOtrosGastos: art19(
    "2",
    "2. Tendrán la consideración de gastos deducibles exclusivamente los siguientes:",
    2012,
    2014
  ),
  otrosGastos: art19(
    "2.f",
    "f) En concepto de otros gastos distintos de los anteriores, 2.000 euros anuales.",
    2015
  ),
  otrosGastosMovilidad: art19(
    "2.f, párrafo segundo",
    "Tratándose de contribuyentes desempleados inscritos en la oficina de empleo que acepten un puesto de trabajo que exija el traslado de su residencia habitual a un nuevo municipio, en las condiciones que reglamentariamente se determinen, se incrementará dicha cuantía, en el periodo impositivo en el que se produzca el cambio de residencia y en el siguiente, en 2.000 euros anuales adicionales.",
    2015
  ),
  otrosGastosDiscapacidad: art19(
    "2.f, párrafo tercero",
    "Tratándose de personas con discapacidad que obtengan rendimientos del trabajo como trabajadores activos, se incrementará dicha cuantía en 3.500 euros anuales. Dicho incremento será de 7.750 euros anuales, para las personas con discapacidad que siendo trabajadores activos acrediten necesitar ayuda de terceras personas o movilidad reducida, o un grado de discapacidad igual o superior al 65 por ciento.",
    2015
  ),
  limiteOtrosGastos: art19(
    "2.f, párrafo cuarto",
    "Los gastos deducibles a que se refiere esta letra f) tendrán como límite el rendimiento íntegro del trabajo una vez minorado por el resto de gastos deducibles previstos en este apartado.",
    2015
  ),
  // El Real Decreto 633/2015 rige para los períodos iniciados desde el
  // 1-1-2015 (disposición final 2.ª.2), aunque entre en vigor el 12-7-2015.
  atribucionIncrementos: referencia({
    norma: RIRPF,
    bloque: "a11",
    cita: "Real Decreto 439/2007, art. 11.2 (redacción del Real Decreto 633/2015)",
    redaccion: RD_633_2015,
    vigenteDesde: "2015-07-12",
    desde: 2015,
    hasta: 2026,
    sha256: SHA_RIRPF_A11,
    literal:
      "2. A efectos de la aplicación del límite previsto en el último párrafo de la letra f) del artículo 19.2 de la Ley del Impuesto, cuando el contribuyente obtenga en el mismo período impositivo rendimientos derivados de un trabajo que permita computar un mayor gasto deducible de los previstos en el segundo y tercer párrafo de dicha letra f) y otros rendimientos del trabajo, el incremento del gasto deducible se atribuirá exclusivamente a los rendimientos íntegros del trabajo señalados en primer lugar.",
  }),
} as const

/** Importes del art. 19.2 en céntimos. */
export interface NormativaGastosTrabajo {
  readonly limiteColegioProfesionalCentimos: number
  readonly limiteDefensaJuridicaCentimos: number
  /** Letra f): no existe en las redacciones de 2012 a 2014. */
  readonly otrosGastos: {
    readonly generalCentimos: number
    readonly movilidadGeograficaCentimos: number
    readonly discapacidadCentimos: number
    readonly discapacidadConAyudaO65Centimos: number
  } | null
}

const centimosDe = (valor: DecimalCanonico): number =>
  new Decimal(valor).mul(100).toNumber()

const REGLAS_TRABAJO_POR_ID: ReadonlyMap<string, ReglaTrabajo> = new Map(
  entradasTrabajoCatalogo().reglas.map((r) => [r.id, r])
)

const reglaCatalogo = (id: string): ReglaTrabajo => {
  const regla = REGLAS_TRABAJO_POR_ID.get(id)
  if (regla === undefined) {
    throw new Error(`Falta la regla de trabajo ${id} en el catálogo normativo.`)
  }
  return regla
}

const gastosDesdeCatalogo = (
  g: GastosTrabajoCatalogo
): NormativaGastosTrabajo => ({
  limiteColegioProfesionalCentimos: centimosDe(g.limiteColegioProfesional),
  limiteDefensaJuridicaCentimos: centimosDe(g.limiteDefensaJuridica),
  otrosGastos:
    g.otrosGastos === null
      ? null
      : {
          generalCentimos: centimosDe(g.otrosGastos.general),
          movilidadGeograficaCentimos: centimosDe(
            g.otrosGastos.movilidadGeografica
          ),
          discapacidadCentimos: centimosDe(g.otrosGastos.discapacidad),
          discapacidadConAyudaO65Centimos: centimosDe(
            g.otrosGastos.discapacidadConAyudaO65
          ),
        },
})

const GASTOS_2012_A_2014: NormativaGastosTrabajo = gastosDesdeCatalogo(
  reglaCatalogo("trabajo:2012-2014").gastos
)

const GASTOS_DESDE_2015: NormativaGastosTrabajo = gastosDesdeCatalogo(
  reglaCatalogo("trabajo:2015").gastos
)

/**
 * Tramo decreciente de la reducción del art. 20: por encima de `desde`, la
 * reducción es `cuantia − factor × (rendimiento − desde)`.
 */
export interface TramoDecreciente {
  readonly desdeCentimos: number
  readonly cuantiaCentimos: number
  readonly factor: string
}

/**
 * Reducción del art. 20 desde la Ley 26/2014: solo con rendimiento neto
 * previo (íntegro menos gastos a–e) inferior a `limiteExcluyente` y sin
 * otras rentas superiores a 6.500 €.
 */
export interface ReduccionPorTramos {
  readonly limiteExcluyenteCentimos: number
  readonly maximaCentimos: number
  readonly tramos: readonly [
    TramoDecreciente,
    ...ReadonlyArray<TramoDecreciente>,
  ]
  readonly umbralOtrasRentasCentimos: number
  readonly referencias: Referencias
}

/**
 * Reducción del art. 20 en la redacción de la Ley 39/2010 (2012-2014): una
 * cuantía decreciente con suelo, un incremento del 100 % por prolongación
 * laboral o movilidad geográfica y una reducción adicional por discapacidad.
 */
export interface ReduccionLey39De2010 {
  readonly _tag: "Ley39De2010"
  readonly umbralInferiorCentimos: number
  readonly umbralSuperiorCentimos: number
  readonly maximaCentimos: number
  readonly factor: string
  readonly minimaCentimos: number
  readonly umbralOtrasRentasCentimos: number
  readonly discapacidadCentimos: number
  readonly discapacidadConAyudaO65Centimos: number
  readonly referencias: {
    readonly cuantia: ReferenciaNormativa
    readonly incremento: ReferenciaNormativa
    readonly discapacidad: ReferenciaNormativa
    readonly saldo: ReferenciaNormativa
  }
}

export type NormativaReduccionTrabajo =
  | ReduccionLey39De2010
  | ({ readonly _tag: "PorTramos" } & ReduccionPorTramos)
  | {
      readonly _tag: "Transitoria2018"
      /** Normativa vigente a 31-12-2017. */
      readonly anterior: ReduccionPorTramos
      /** Normativa vigente a 1-1-2019 (Ley 6/2018). */
      readonly posterior: ReduccionPorTramos
      /** Entrada en vigor de la Ley 6/2018. */
      readonly entradaEnVigor: FechaCivil
      readonly referencia: ReferenciaNormativa
    }

const art20 = ({
  redaccion,
  vigenteDesde,
  desde,
  hasta,
  apartado = "",
  nota = "",
  literal,
}: {
  readonly redaccion: string
  readonly vigenteDesde: string
  readonly desde: AnioFiscal
  readonly hasta: AnioFiscal
  readonly apartado?: string
  readonly nota?: string
  readonly literal: string
}) =>
  referencia({
    bloque: "a20",
    cita: `Ley 35/2006, art. 20${apartado}${nota}`,
    redaccion,
    vigenteDesde,
    desde,
    hasta,
    sha256: SHA_A20,
    literal,
  })

/**
 * Art. 20 en la redacción de la Ley 39/2010. `nota` completa la cita cuando
 * se aplica fuera de su vigencia (DT 6.ª LIRPF en 2015).
 */
const reduccionLey39De2010 = (
  desde: AnioFiscal,
  hasta: AnioFiscal,
  nota = ""
): ReduccionLey39De2010 => {
  const red = reglaCatalogo("trabajo:2012-2014").reduccion
  if (red._tag !== "Ley39De2010") {
    throw new Error("Regla trabajo:2012-2014 incompatible con Ley39De2010")
  }
  return {
    _tag: "Ley39De2010",
    umbralInferiorCentimos: centimosDe(red.umbralInferior),
    umbralSuperiorCentimos: centimosDe(red.umbralSuperior),
    maximaCentimos: centimosDe(red.maxima),
    factor: red.factor,
    minimaCentimos: centimosDe(red.minima),
    umbralOtrasRentasCentimos: centimosDe(red.umbralOtrasRentas),
    discapacidadCentimos: centimosDe(red.discapacidad),
    discapacidadConAyudaO65Centimos: centimosDe(red.discapacidadConAyudaO65),
    referencias: {
    cuantia: art20({
      redaccion: LEY_39_2010,
      vigenteDesde: "2011-01-12",
      desde,
      hasta,
      nota,
      apartado: ".1",
      literal:
        "a) Contribuyentes con rendimientos netos del trabajo iguales o inferiores a 9.180 euros: 4.080 euros anuales. b) Contribuyentes con rendimientos netos del trabajo comprendidos entre 9.180,01 y 13.260 euros: 4.080 euros menos el resultado de multiplicar por 0,35 la diferencia entre el rendimiento del trabajo y 9.180 euros anuales. c) Contribuyentes con rendimientos netos del trabajo superiores a 13.260 euros o con rentas, excluidas las exentas, distintas de las del trabajo superiores a 6.500 euros: 2.652 euros anuales.",
    }),
    incremento: art20({
      redaccion: LEY_39_2010,
      vigenteDesde: "2011-01-12",
      desde,
      hasta,
      nota,
      apartado: ".2",
      literal:
        "2. Se incrementará en un 100 por ciento el importe de la reducción prevista en el apartado 1 de este artículo, en los siguientes supuestos: a) Trabajadores activos mayores de 65 años que continúen o prolonguen la actividad laboral, en las condiciones que reglamentariamente se determinen. b) Contribuyentes desempleados inscritos en la oficina de empleo que acepten un puesto de trabajo que exija el traslado de su residencia habitual a un nuevo municipio, en las condiciones que reglamentariamente se determinen. Este incremento se aplicará en el periodo impositivo en el que se produzca el cambio de residencia y en el siguiente.",
    }),
    discapacidad: art20({
      redaccion: LEY_39_2010,
      vigenteDesde: "2011-01-12",
      desde,
      hasta,
      nota,
      apartado: ".3",
      literal:
        "3. Adicionalmente, las personas con discapacidad que obtengan rendimientos del trabajo como trabajadores activos podrán minorar el rendimiento neto del trabajo en 3.264 euros anuales. Dicha reducción será de 7.242 euros anuales, para las personas con discapacidad que siendo trabajadores activos acrediten necesitar ayuda de terceras personas o movilidad reducida, o un grado de minusvalía igual o superior al 65 por ciento.",
    }),
    saldo: art20({
      redaccion: LEY_39_2010,
      vigenteDesde: "2011-01-12",
      desde,
      hasta,
      nota,
      apartado: ".4",
      literal:
        "4. Como consecuencia de la aplicación de las reducciones previstas en este artículo, el saldo resultante no podrá ser negativo.",
    }),
  },
  }
}

const REDUCCION_2012_A_2014 = reduccionLey39De2010(2012, 2014)

const SALDO_NO_NEGATIVO =
  "Como consecuencia de la aplicación de la reducción prevista en este artículo, el saldo resultante no podrá ser negativo."
// La redacción de la Ley 31/2022 (2023) escribe «esta ley» en minúscula.
const rendimientoPrevio = (ley: "Ley" | "ley" = "Ley") =>
  `A estos efectos, el rendimiento neto del trabajo será el resultante de minorar el rendimiento íntegro en los gastos previstos en las letras a), b), c), d) y e) del artículo 19.2 de esta ${ley}.`

const tramosDesdeCatalogo = (
  red: ReduccionPorTramosCatalogo,
  referenciaArt20: ReferenciaNormativa
): ReduccionPorTramos => {
  const [primero, ...resto] = red.tramos.map((t) => ({
    desdeCentimos: centimosDe(t.desde),
    cuantiaCentimos: centimosDe(t.cuantia),
    factor: t.factor,
  }))
  return {
    limiteExcluyenteCentimos: centimosDe(red.limiteExcluyente),
    maximaCentimos: centimosDe(red.maxima),
    tramos: [primero!, ...resto],
    umbralOtrasRentasCentimos: centimosDe(red.umbralOtrasRentas),
    referencias: [referenciaArt20],
  }
}

const reduccionPorTramosCatalogo = (id: string): ReduccionPorTramosCatalogo => {
  const red = reglaCatalogo(id).reduccion
  if (red._tag !== "PorTramos") {
    throw new Error(`Regla ${id} incompatible con PorTramos`)
  }
  return red
}

const REDUCCION_2015_A_2017 = tramosDesdeCatalogo(
  reduccionPorTramosCatalogo("trabajo:2016-2017"),
  art20({
    redaccion: LEY_26_2014,
    vigenteDesde: "2015-01-01",
    desde: 2015,
    hasta: 2018,
    literal: `Los contribuyentes con rendimientos netos del trabajo inferiores a 14.450 euros siempre que no tengan rentas, excluidas las exentas, distintas de las del trabajo superiores a 6.500 euros, minorarán el rendimiento neto del trabajo en las siguientes cuantías: a) Contribuyentes con rendimientos netos del trabajo iguales o inferiores a 11.250 euros: 3.700 euros anuales. b) Contribuyentes con rendimientos netos del trabajo comprendidos entre 11.250 y 14.450 euros: 3.700 euros menos el resultado de multiplicar por 1,15625 la diferencia entre el rendimiento del trabajo y 11.250 euros anuales. ${rendimientoPrevio()} ${SALDO_NO_NEGATIVO}`,
  })
)

const REDUCCION_2018_A_2022 = tramosDesdeCatalogo(
  reduccionPorTramosCatalogo("trabajo:2019-2022"),
  art20({
    redaccion: LEY_6_2018,
    vigenteDesde: "2018-07-05",
    desde: 2018,
    hasta: 2022,
    literal: `Los contribuyentes con rendimientos netos del trabajo inferiores a 16.825 euros siempre que no tengan rentas, excluidas las exentas, distintas de las del trabajo superiores a 6.500 euros, minorarán el rendimiento neto del trabajo en las siguientes cuantías: a) Contribuyentes con rendimientos netos del trabajo iguales o inferiores a 13.115 euros: 5.565 euros anuales. b) Contribuyentes con rendimientos netos del trabajo comprendidos entre 13.115 y 16.825 euros: 5.565 euros menos el resultado de multiplicar por 1,5 la diferencia entre el rendimiento del trabajo y 13.115 euros anuales. ${rendimientoPrevio()} ${SALDO_NO_NEGATIVO}`,
  })
)

const REDUCCION_2023 = tramosDesdeCatalogo(
  reduccionPorTramosCatalogo("trabajo:2023"),
  art20({
    redaccion: LEY_31_2022,
    vigenteDesde: "2023-01-01",
    desde: 2023,
    hasta: 2023,
    literal: `Los contribuyentes con rendimientos netos del trabajo inferiores a 19.747,5 euros siempre que no tengan rentas, excluidas las exentas, distintas de las del trabajo superiores a 6.500 euros, minorarán el rendimiento neto del trabajo en las siguientes cuantías: a) Contribuyentes con rendimientos netos del trabajo iguales o inferiores a 14.047,5 euros: 6.498 euros anuales. b) Contribuyentes con rendimientos netos del trabajo comprendidos entre 14.047,5 y 19.747,5 euros: 6.498 euros menos el resultado de multiplicar por 1,14 la diferencia entre el rendimiento del trabajo y 14.047,5 euros anuales. ${rendimientoPrevio("ley")} ${SALDO_NO_NEGATIVO}`,
  })
)

const REDUCCION_DESDE_2024 = tramosDesdeCatalogo(
  reduccionPorTramosCatalogo("trabajo:2024-2026"),
  art20({
    redaccion: RDL_4_2024,
    vigenteDesde: "2024-06-28",
    desde: 2024,
    hasta: 2026,
    literal: `Los contribuyentes con rendimientos netos del trabajo inferiores a 19.747,5 euros siempre que no tengan rentas, excluidas las exentas, distintas de las del trabajo superiores a 6.500 euros, minorarán el rendimiento neto del trabajo en las siguientes cuantías: a) Contribuyentes con rendimientos netos del trabajo iguales o inferiores a 14.852 euros: 7.302 euros anuales. b) Contribuyentes con rendimientos netos del trabajo superiores a 14.852 euros, pero iguales o inferiores a 17.673,52 euros: 7.302 euros menos el resultado de multiplicar por 1,75 la diferencia entre el rendimiento del trabajo y 14.852 euros anuales. c) Contribuyentes con rendimientos netos del trabajo comprendidos entre 17.673,52 y 19.747,5 euros: 2.364,34 euros menos el resultado de multiplicar por 1,14 la diferencia entre el rendimiento del trabajo y 17.673,52 euros anuales. ${rendimientoPrevio()} ${SALDO_NO_NEGATIVO}`,
  })
)

const TRANSITORIA_2018: NormativaReduccionTrabajo = {
  _tag: "Transitoria2018",
  anterior: REDUCCION_2015_A_2017,
  posterior: REDUCCION_2018_A_2022,
  entradaEnVigor: { anio: 2018, mes: 7, dia: 5 },
  referencia: referencia({
    bloque: "da",
    cita: "Ley 35/2006, DA 47.ª [sic] (añadida por el art. 59.Dos de la Ley 6/2018), apartado 1",
    redaccion: LEY_6_2018,
    vigenteDesde: "2018-07-05",
    desde: 2018,
    hasta: 2018,
    sha256: SHA_DA,
    literal:
      "1. En el período impositivo 2018, cuando el impuesto se hubiera devengado con anterioridad a la entrada en vigor de la Ley de Presupuestos Generales del Estado para el año 2018, la reducción por obtención de rendimientos del trabajo a que se refiere el artículo 20 de esta Ley será la prevista en la normativa vigente a 31 de diciembre de 2017. Cuando el impuesto correspondiente al período impositivo 2018 se hubiera devengado a partir de la entrada en vigor de la Ley de Presupuestos Generales del Estado para el año 2018, la reducción por obtención de rendimientos del trabajo a que se refiere el artículo 20 de esta Ley será la resultante de incrementar la cuantía derivada de la aplicación de la normativa vigente a 31 de diciembre de 2017 en la mitad de la diferencia positiva resultante de minorar el importe de la reducción por obtención de rendimientos del trabajo aplicando la normativa vigente a 1 de enero de 2019 en la cuantía de la reducción calculada con arreglo a la normativa vigente a 31 de diciembre de 2017.",
  }),
}

/**
 * DT 6.ª LIRPF: quien tuvo derecho en 2014 al incremento por movilidad
 * geográfica del art. 20.2.b, por un puesto aceptado ese año que sigue
 * desempeñando en 2015, puede aplicar en 2015 ese incremento (el 100 % de la
 * reducción del art. 20.1, ambos en la redacción vigente a 31-12-2014) en
 * lugar de los 2.000 € del párrafo segundo de la letra f) del art. 19.2. El
 * Manual de Renta 2015 de la AEAT (pp. 114-115) lo describe así.
 */
export interface MovilidadTransitoria2015 {
  readonly reduccion2014: ReduccionLey39De2010
  readonly referencia: ReferenciaNormativa
}

const MOVILIDAD_TRANSITORIA_2015: MovilidadTransitoria2015 = {
  reduccion2014: reduccionLey39De2010(
    2015,
    2015,
    " (redacción de la Ley 39/2010, aplicable en 2015 por la DT 6.ª)"
  ),
  referencia: referencia({
    bloque: "dtsexta",
    cita: "Ley 35/2006, DT 6.ª (añadida por la Ley 26/2014)",
    redaccion: LEY_26_2014,
    vigenteDesde: "2015-01-01",
    desde: 2015,
    hasta: 2015,
    sha256: SHA_DT_SEXTA,
    literal:
      "Los contribuyentes que hubieran tenido derecho a aplicar en 2014 la reducción prevista en la letra b) del apartado 2 del artículo 20 de esta Ley, en su redacción vigente a 31 de diciembre de 2014, como consecuencia de haber aceptado en dicho ejercicio un puesto de trabajo, y continúen desempeñando dicho trabajo en el período impositivo 2015, podrán aplicar en dicho período impositivo la reducción a que se refiere el artículo 20 de esta Ley, en su redacción vigente a 31 de diciembre de 2014, en lugar de la reducción prevista en el segundo párrafo de la letra f) del apartado 2 del artículo 19 de esta Ley.",
  }),
}

export interface NormativaTrabajo {
  readonly ejercicio: AnioFiscal
  readonly gastos: NormativaGastosTrabajo
  readonly reduccion: NormativaReduccionTrabajo
  /** Opción de la DT 6.ª LIRPF: solo existe en 2015. */
  readonly movilidadTransitoria: MovilidadTransitoria2015 | null
}

const porTramos = (
  reduccion: ReduccionPorTramos
): NormativaReduccionTrabajo => ({ _tag: "PorTramos", ...reduccion })

const normativa = (
  ejercicio: AnioFiscal,
  gastos: NormativaGastosTrabajo,
  reduccion: NormativaReduccionTrabajo
): NormativaTrabajo => ({
  ejercicio,
  gastos,
  reduccion,
  movilidadTransitoria: ejercicio === 2015 ? MOVILIDAD_TRANSITORIA_2015 : null,
})

/** Arts. 19 y 20 LIRPF aplicables a cada ejercicio de 2012 a 2026. */
export const NORMATIVA_TRABAJO: Readonly<Record<AnioFiscal, NormativaTrabajo>> =
  {
    2012: normativa(2012, GASTOS_2012_A_2014, REDUCCION_2012_A_2014),
    2013: normativa(2013, GASTOS_2012_A_2014, REDUCCION_2012_A_2014),
    2014: normativa(2014, GASTOS_2012_A_2014, REDUCCION_2012_A_2014),
    2015: normativa(2015, GASTOS_DESDE_2015, porTramos(REDUCCION_2015_A_2017)),
    2016: normativa(2016, GASTOS_DESDE_2015, porTramos(REDUCCION_2015_A_2017)),
    2017: normativa(2017, GASTOS_DESDE_2015, porTramos(REDUCCION_2015_A_2017)),
    2018: normativa(2018, GASTOS_DESDE_2015, TRANSITORIA_2018),
    2019: normativa(2019, GASTOS_DESDE_2015, porTramos(REDUCCION_2018_A_2022)),
    2020: normativa(2020, GASTOS_DESDE_2015, porTramos(REDUCCION_2018_A_2022)),
    2021: normativa(2021, GASTOS_DESDE_2015, porTramos(REDUCCION_2018_A_2022)),
    2022: normativa(2022, GASTOS_DESDE_2015, porTramos(REDUCCION_2018_A_2022)),
    2023: normativa(2023, GASTOS_DESDE_2015, porTramos(REDUCCION_2023)),
    2024: normativa(2024, GASTOS_DESDE_2015, porTramos(REDUCCION_DESDE_2024)),
    2025: normativa(2025, GASTOS_DESDE_2015, porTramos(REDUCCION_DESDE_2024)),
    2026: normativa(2026, GASTOS_DESDE_2015, porTramos(REDUCCION_DESDE_2024)),
  }

/**
 * Resuelve la aplicación vigente del componente «trabajo» en el catálogo C1
 * para la residencia y fecha de devengo dadas. Garantiza cobertura y
 * adjudicación aprobada antes de liquidar el rendimiento del trabajo.
 */
export const resolverNormativaTrabajo = Effect.fn(
  "NormativaTrabajo.resolver"
)(function* ({
  residencia,
  devengo,
}: {
  readonly residencia: Residencia
  readonly devengo: FechaCatalogo
}) {
  const catalogo = yield* CatalogoNormativo
  const resolucion = yield* catalogo.consultar({
    residencia,
    gravamen: "estatal",
    componente: "trabajo",
    devengo,
  })
  if (
    resolucion._tag !== "Determinada" ||
    resolucion.rama._tag !== "Aplicable"
  ) {
    return yield* Effect.die(
      new Error(`Aplicación de trabajo no determinada para ${devengo}`)
    )
  }
  return {
    aplicacion: resolucion.rama.regla.aplicacion.id as AplicacionId,
    regla: resolucion.rama.regla.regla as ReglaTrabajo,
    cierre: resolucion.cierre,
  }
})
