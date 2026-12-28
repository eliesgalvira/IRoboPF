// Evidencias del BOE que sostienen cada paso de las deducciones estatales.
//
// Misma forma que `Edicion` y `Evidencia` del catálogo normativo (contrato C1,
// `lib/catalogo/esquema.ts`): localizador `Bloque` de la API de legislación
// consolidada con su redacción y fecha de vigencia, literal y propiedad
// `lectura-literal`. El literal es el texto del bloque sin etiquetas y con los
// espacios colapsados. Cada edición se capturó el 2026-12-19 y su SHA-256 es el
// de la respuesta íntegra de la API, que puede volver a descargarse de la URL
// de cada edición para comprobarlo.

export interface EdicionBoe {
  readonly documentoSha256: string
  readonly autoridad: "BOE"
  readonly funcion: "consolidacion" | "publicacion-normativa"
  readonly idOficial: string
  readonly soporte: "xml"
  readonly url: string
}

export interface LocalizadorBloque {
  readonly _tag: "Bloque"
  readonly norma: string
  readonly bloque: string
  readonly redaccion: string | null
  readonly fechaVigencia: string | null
  readonly tabla: null
  readonly fila: null
  readonly parrafo: string | null
}

export interface EvidenciaBoe {
  readonly id: string
  readonly documentoSha256: string
  readonly localizador: LocalizadorBloque
  readonly literal: string
  readonly propiedad: "lectura-literal"
  readonly facsimil: null
}

const API_CONSOLIDADA =
  "https://www.boe.es/datosabiertos/api/legislacion-consolidada/id"

const consolidada = (
  idOficial: string,
  bloque: string,
  documentoSha256: string
): EdicionBoe & { readonly bloque: string } => ({
  documentoSha256,
  autoridad: "BOE",
  funcion: "consolidacion",
  idOficial,
  soporte: "xml",
  url: `${API_CONSOLIDADA}/${idOficial}/texto/bloque/${bloque}`,
  bloque,
})

const LIRPF = "BOE-A-2006-20764"

export const EDICIONES = {
  lirpfArt67: consolidada(
    LIRPF,
    "a67",
    "020004909056862893953126bf68d0defc30b68b26de346a9ec4a24a61c7f91e"
  ),
  lirpfArt68: consolidada(
    LIRPF,
    "a68",
    "22dfa967b2c87d933194849f60d7a7d940003d4f6bbf60d29647fc4399d0b614"
  ),
  lirpfArt69: consolidada(
    LIRPF,
    "a69",
    "8d2765842d54ffa10e17c77205a680b70361796bda1080e51d79b204f3f6011a"
  ),
  lirpfArt70: consolidada(
    LIRPF,
    "a70",
    "8d2765842d54ffa10e17c77205a680b70361796bda1080e51d79b204f3f6011a"
  ),
  lirpfArt77: consolidada(
    LIRPF,
    "a77",
    "1b7d074b5a73bc67eb6b6af3cbd91393049369d56078d10a915707453a4b4b84"
  ),
  lirpfArt78: consolidada(
    LIRPF,
    "a78",
    "1924ea0901d5c9060f01a6c9fc1eb445416f7890ebf4089abc8a2629be32e317"
  ),
  lirpfDt15: consolidada(
    LIRPF,
    "dtdecimoquinta",
    "258ef4a4835c938b3521452b12fd51579ce119634db6dfda6e8be15fb2dc3237"
  ),
  lirpfDt18: consolidada(
    LIRPF,
    "dtdecimoctava",
    "7280f86b71842b33a621e553a9007cde79151647940975687d29d05d92893311"
  ),
  lirpfDa50: consolidada(
    LIRPF,
    "da-4",
    "f97545ba756d1bf456ded5e62d19fec1e0df2b8b741c14260839e7d2de64967c"
  ),
  lirpfDa58: consolidada(
    LIRPF,
    "da-11",
    "195f460163d7c58a6e8024b4d532526632a5537a9ec6089f991b95bfa47da32c"
  ),
  lirpfDa62: consolidada(
    LIRPF,
    "da-16",
    "966cc3136020e88ba93d7a548655d00b8b3437b5dc142735907274d7e878409e"
  ),
  ley49Art19: consolidada(
    "BOE-A-2002-25039",
    "a19",
    "736058de2c65072498bf5b829aaaa7c86c6dc01c68fc52156de21186dca03d6c"
  ),
  ley49Art22: consolidada(
    "BOE-A-2002-25039",
    "a22",
    "2f2cb91f16cc93c1f965f31d134ffba82bfbfa6dc79babd70f7b1728aa29c6ed"
  ),
  ley49Dt5: consolidada(
    "BOE-A-2002-25039",
    "dt",
    "a82f3eef349ccefecd64b5d80370efcd567c03d89b3e6868ebd70ff38f83a1ca"
  ),
  ley14de2013Df13: consolidada(
    "BOE-A-2013-10074",
    "dfdecimotercera",
    "e3e6d698c15983367fdc42b303561c55f200f0ca57447f6f69ef60ba1e360d98"
  ),
  ley6de2018Art66: consolidada(
    "BOE-A-2018-9268",
    "a6",
    "0a98c14591ffe820d7a12c117ff760416d7ad797ec5aaee4e5ffb88995c8a4f7"
  ),
  rdl29de2026: {
    documentoSha256:
      "b303654a9b20f7c08856df13da38bc437f3bbe0ec461fd40d406a3a748d96788",
    autoridad: "BOE",
    funcion: "publicacion-normativa",
    idOficial: "BOE-A-2026-20823",
    soporte: "xml",
    url: "https://www.boe.es/diario_boe/xml.php?id=BOE-A-2026-20823",
    bloque: "texto",
  },
} as const satisfies Record<string, EdicionBoe & { readonly bloque: string }>

type ClaveEdicion = keyof typeof EDICIONES

/** Redacción de un bloque: norma modificadora y fecha de vigencia. */
interface Redaccion {
  readonly norma: string
  readonly vigencia: string
}

const r = (norma: string, vigencia: string): Redaccion => ({ norma, vigencia })

// Redacciones citadas. La fecha es `fecha_vigencia` de la versión en la API.
export const REDACCIONES = {
  lirpfOriginal: r(LIRPF, "2007-01-01"),
  ley22de2009: r("BOE-A-2009-20375", "2010-01-01"),
  rdl20de2011: r("BOE-A-2011-20638", "2012-01-01"),
  ley16de2012: r("BOE-A-2012-15650", "2012-12-28"),
  ley14de2013: r("BOE-A-2013-10074", "2013-09-29"),
  ley26de2014: r("BOE-A-2014-12327", "2015-01-01"),
  ley6de2018: r("BOE-A-2018-9268", "2018-07-05"),
  ley28de2022: r("BOE-A-2022-21739", "2023-01-01"),
  rdl29de2026: r("BOE-A-2026-20823", "2026-10-08"),
  ley49Original: r("BOE-A-2002-25039", "2002-12-25"),
  ley27de2014: r("BOE-A-2014-12328", "2014-11-29"),
  rdl17de2020: r("BOE-A-2020-4832", "2020-05-07"),
  ley14de2021: r("BOE-A-2021-16477", "2021-10-13"),
  rdl6de2023: r("BOE-A-2023-25758", "2024-01-01"),
  rdl19de2021: r("BOE-A-2021-16230", "2021-10-06"),
  rdl18de2022: r("BOE-A-2022-17040", "2023-01-01"),
  rdl8de2023: r("BOE-A-2023-26452", "2023-12-29"),
  rdl7de2026: r("BOE-A-2026-6544", "2026-03-22"),
  rdl5de2023: r("BOE-A-2023-15135", "2023-06-30"),
  rdl3de2025: r("BOE-A-2025-6596", "2025-04-02"),
} as const

export type ClaveRedaccion = keyof typeof REDACCIONES

const evidencia = (
  edicion: ClaveEdicion,
  redaccion: Redaccion | null,
  clave: string,
  literal: string
): EvidenciaBoe => {
  const { idOficial, bloque, documentoSha256 } = EDICIONES[edicion]
  const version = redaccion === null ? "publicacion" : redaccion.norma
  return {
    id: `${idOficial}/${bloque}@${version}#${clave}`,
    documentoSha256,
    localizador: {
      _tag: "Bloque",
      norma: idOficial,
      bloque,
      redaccion: redaccion === null ? null : redaccion.norma,
      fechaVigencia: redaccion === null ? null : redaccion.vigencia,
      tabla: null,
      fila: null,
      parrafo: null,
    },
    literal,
    propiedad: "lectura-literal",
    facsimil: null,
  }
}

const R = REDACCIONES

// ---------------------------------------------------------------------------
// Arts. 67 y 77: a qué cuota va cada deducción y suelo cero.

const SUELO_67 =
  "2. El resultado de las operaciones a que se refiere el apartado anterior no podrá ser negativo."

export const reparto = {
  estatal2010: evidencia(
    "lirpfArt67",
    R.ley22de2009,
    "mitad-2-a-7",
    "b) El 50 por ciento del importe total de las deducciones previstas en los apartados 2, 3, 4, 5, 6 y 7 del artículo 68 de esta Ley."
  ),
  estatalVivienda2010: evidencia(
    "lirpfArt67",
    R.ley22de2009,
    "vivienda",
    "a) La deducción por inversión en vivienda habitual prevista en el apartado 1 del artículo 68 de esta Ley."
  ),
  estatalSuelo2010: evidencia("lirpfArt67", R.ley22de2009, "suelo", SUELO_67),
  estatal2013: evidencia(
    "lirpfArt67",
    R.ley14de2013,
    "mitad-2-a-7",
    "b) El 50 por ciento del importe total de las deducciones previstas en los apartados 2, 3, 4, 5, 6 y 7 del artículo 68 de esta Ley."
  ),
  estatalEmpresas2013: evidencia(
    "lirpfArt67",
    R.ley14de2013,
    "empresas",
    "a) La deducción por inversión en empresas de nueva o reciente creación prevista en el apartado 1 del artículo 68 de esta Ley."
  ),
  estatalSuelo2013: evidencia("lirpfArt67", R.ley14de2013, "suelo", SUELO_67),
  estatal2015: evidencia(
    "lirpfArt67",
    R.ley26de2014,
    "mitad-2-a-5",
    "b) El 50 por ciento del importe total de las deducciones previstas en los apartados 2, 3, 4 y 5 del artículo 68 de esta Ley."
  ),
  estatalEmpresas2015: evidencia(
    "lirpfArt67",
    R.ley26de2014,
    "empresas",
    "a) La deducción por inversión en empresas de nueva o reciente creación prevista en el apartado 1 del artículo 68 de esta Ley."
  ),
  estatalSuelo2015: evidencia("lirpfArt67", R.ley26de2014, "suelo", SUELO_67),
  estatal2026: evidencia(
    "lirpfArt67",
    R.rdl29de2026,
    "mitad-2-a-5",
    "b) El 50 por ciento del importe total de las deducciones previstas en los apartados 2, 3, 4 y 5 del artículo 68 de esta ley."
  ),
  estatalApartados1y6de2026: evidencia(
    "lirpfArt67",
    R.rdl29de2026,
    "apartados-1-y-6",
    "a) Las deducciones previstas en el apartado 1 y 6 del artículo 68 de esta ley."
  ),
  estatalSuelo2026: evidencia("lirpfArt67", R.rdl29de2026, "suelo", SUELO_67),
  autonomica2010: evidencia(
    "lirpfArt77",
    R.ley22de2009,
    "mitad-2-a-7",
    "b) El 50 por ciento del importe total de las deducciones previstas en los apartados 2, 3, 4, 5, 6 y 7 del artículo 68 de esta Ley, con los límites y requisitos de situación patrimonial previstos en sus artículos 69 y 70."
  ),
  autonomicaVivienda2010: evidencia(
    "lirpfArt77",
    R.ley22de2009,
    "vivienda",
    "a) El tramo autonómico de la deducción por inversión en vivienda habitual prevista en el artículo 78 de esta Ley, con los límites y requisitos de situación patrimonial establecidos en su artículo 70."
  ),
  autonomicaSuelo2010: evidencia(
    "lirpfArt77",
    R.ley22de2009,
    "suelo",
    SUELO_67
  ),
  autonomica2013: evidencia(
    "lirpfArt77",
    R.ley14de2013,
    "mitad-2-a-7",
    "a) El 50 por ciento del importe total de las deducciones previstas en los apartados 2, 3, 4, 5, 6 y 7 del artículo 68 de esta Ley, con los límites y requisitos de situación patrimonial previstos en sus artículos 69 y 70."
  ),
  autonomicaSuelo2013: evidencia(
    "lirpfArt77",
    R.ley14de2013,
    "suelo",
    SUELO_67
  ),
  autonomica2015: evidencia(
    "lirpfArt77",
    R.ley26de2014,
    "mitad-2-a-5",
    "a) El 50 por ciento del importe total de las deducciones previstas en los apartados 2, 3, 4 y 5 del artículo 68 de esta Ley, con los límites y requisitos de situación patrimonial previstos en sus artículos 69 y 70."
  ),
  autonomicaSuelo2015: evidencia(
    "lirpfArt77",
    R.ley26de2014,
    "suelo",
    SUELO_67
  ),
} as const

// ---------------------------------------------------------------------------
// Inversión en vivienda habitual: art. 68.1 en su redacción de 2012 y DT 18.ª.

export const vivienda = {
  porcentajeEstatal: evidencia(
    "lirpfArt68",
    R.rdl20de2011,
    "vivienda-porcentaje",
    "1.º Los contribuyentes podrán deducirse el 7,5 por ciento de las cantidades satisfechas en el período de que se trate por la adquisición o rehabilitación de la vivienda que constituya o vaya a constituir la residencia habitual del contribuyente."
  ),
  baseMaxima: evidencia(
    "lirpfArt68",
    R.rdl20de2011,
    "vivienda-base",
    "La base máxima de esta deducción será de 9.040 euros anuales"
  ),
  cuentaVivienda: evidencia(
    "lirpfArt68",
    R.rdl20de2011,
    "vivienda-cuenta",
    "con el límite, conjuntamente con el previsto en el párrafo anterior, de 9.040 euros anuales."
  ),
  adecuacionBase: evidencia(
    "lirpfArt68",
    R.rdl20de2011,
    "adecuacion-base",
    "d) La base máxima de esta deducción, independientemente de la fijada en el número 1.º anterior, será de 12.080 euros anuales."
  ),
  adecuacionPorcentaje: evidencia(
    "lirpfArt68",
    R.rdl20de2011,
    "adecuacion-porcentaje",
    "e) El porcentaje de deducción será el 10 por ciento."
  ),
  tramoAutonomicoGeneral: evidencia(
    "lirpfArt78",
    R.ley22de2009,
    "supletorio-general",
    "2. Si la Comunidad Autónoma no hubiese aprobado los porcentajes a que se refiere el apartado anterior, serán de aplicación los siguientes: a) Con carácter general el 7,5 por ciento."
  ),
  tramoAutonomicoAdecuacion: evidencia(
    "lirpfArt78",
    R.ley22de2009,
    "supletorio-adecuacion",
    "b) Cuando se trate de obras de adecuación de la vivienda habitual por personas con discapacidad a que se refiere el número 4.º del artículo 68.1 de esta Ley, el porcentaje será el 10 por ciento."
  ),
  supresion2013: evidencia(
    "lirpfArt68",
    R.ley16de2012,
    "vivienda-suprimida",
    "1. Deducción por inversión en vivienda habitual. (Suprimido)"
  ),
  dt18Adquisicion: evidencia(
    "lirpfDt18",
    R.ley16de2012,
    "letra-a",
    "a) Los contribuyentes que hubieran adquirido su vivienda habitual con anterioridad a 1 de enero de 2013 o satisfecho cantidades con anterioridad a dicha fecha para la construcción de la misma."
  ),
  dt18Rehabilitacion: evidencia(
    "lirpfDt18",
    R.ley16de2012,
    "letra-b",
    "b) Los contribuyentes que hubieran satisfecho cantidades con anterioridad a 1 de enero de 2013 por obras de rehabilitación o ampliación de la vivienda habitual, siempre que las citadas obras estén terminadas antes de 1 de enero de 2017."
  ),
  dt18Adecuacion: evidencia(
    "lirpfDt18",
    R.ley16de2012,
    "letra-c",
    "c) Los contribuyentes que hubieran satisfecho cantidades para la realización de obras e instalaciones de adecuación de la vivienda habitual de las personas con discapacidad con anterioridad a 1 de enero de 2013 siempre y cuando las citadas obras o instalaciones estén concluidas antes de 1 de enero de 2017."
  ),
  dt18DeduccionPrevia: evidencia(
    "lirpfDt18",
    R.ley16de2012,
    "deduccion-previa",
    "En todo caso, resultará necesario que el contribuyente hubiera practicado la deducción por inversión en vivienda habitual en relación con las cantidades satisfechas para la adquisición o construcción de dicha vivienda en un período impositivo devengado con anterioridad a 1 de enero de 2013, salvo que hubiera resultado de aplicación lo dispuesto en el artículo 68.1.2.ª de esta Ley en su redacción vigente a 31 de diciembre de 2012."
  ),
  articulo68_1_2Inversion: evidencia(
    "lirpfArt68",
    R.rdl20de2011,
    "vivienda-2-viviendas-anteriores",
    "2.º Cuando se adquiera una vivienda habitual habiendo disfrutado de la deducción por adquisición de otras viviendas habituales anteriores, no se podrá practicar deducción por la adquisición o rehabilitación de la nueva en tanto las cantidades invertidas en la misma no superen las invertidas en las anteriores, en la medida en que hubiesen sido objeto de deducción."
  ),
  articulo68_1_2Reinversion: evidencia(
    "lirpfArt68",
    R.rdl20de2011,
    "vivienda-2-reinversion",
    "Cuando la enajenación de una vivienda habitual hubiera generado una ganancia patrimonial exenta por reinversión, la base de deducción por la adquisición o rehabilitación de la nueva se minorará en el importe de la ganancia patrimonial a la que se aplique la exención por reinversión. En este caso, no se podrá practicar deducción por la adquisición de la nueva mientras las cantidades invertidas en la misma no superen tanto el precio de la anterior, en la medida en que haya sido objeto de deducción, como la ganancia patrimonial exenta por reinversión."
  ),
  dt18Remision: evidencia(
    "lirpfDt18",
    R.ley16de2012,
    "remision-2012",
    "2. La deducción por inversión en vivienda habitual se aplicará conforme a lo dispuesto en los artículos 67.1, 68.1, 70.1, 77.1, y 78 de la Ley del Impuesto, en su redacción en vigor a 31 de diciembre de 2012, sin perjuicio de los porcentajes de deducción que conforme a lo dispuesto en la Ley 22/2009 hayan sido aprobados por la Comunidad Autónoma."
  ),
} as const

// ---------------------------------------------------------------------------
// Alquiler de la vivienda habitual: art. 68.7 (2012-2014), DT 15.ª y art. 68.6
// (RDL 29/2026).

const articulo687 = (redaccion: Redaccion) => ({
  porcentaje: evidencia(
    "lirpfArt68",
    redaccion,
    "alquiler-porcentaje",
    "Los contribuyentes cuya base imponible sea inferior a 24.107,20 euros anuales podrán deducirse el 10,05 por ciento de las cantidades satisfechas en el período impositivo por el alquiler de su vivienda habitual."
  ),
  baseFija: evidencia(
    "lirpfArt68",
    redaccion,
    "alquiler-base-a",
    "a) cuando la base imponible sea igual o inferior a 17.707,20 euros anuales: 9.040 euros anuales,"
  ),
  baseDecreciente: evidencia(
    "lirpfArt68",
    redaccion,
    "alquiler-base-b",
    "b) cuando la base imponible esté comprendida entre 17.707,20 y 24.107,20 euros anuales: 9.040 euros menos el resultado de multiplicar por 1,4125 la diferencia entre la base imponible y 17.707,20 euros anuales."
  ),
})

/** Art. 68.7 en 2012 (RDL 20/2011) y desde el 29-9-2013 (Ley 14/2013), con el mismo texto. */
const articulo687de2012 = articulo687(R.rdl20de2011)
const articulo687de2013 = articulo687(R.ley14de2013)

export const alquiler = {
  articulo687de2012: articulo687de2012.porcentaje,
  articulo687BaseFijade2012: articulo687de2012.baseFija,
  articulo687BaseDecrecientede2012: articulo687de2012.baseDecreciente,
  articulo687: articulo687de2013.porcentaje,
  articulo687BaseFija: articulo687de2013.baseFija,
  articulo687BaseDecreciente: articulo687de2013.baseDecreciente,
  supresion2015: evidencia(
    "lirpfArt68",
    R.ley26de2014,
    "apartados-6-y-7-suprimidos",
    "Se modifican los apartados 1.1, 2, 3 y 4.3.h) y se suprimen los apartados 6 y 7 por el art. 1.44 a 48 de la Ley 26/2014, de 27 de noviembre."
  ),
  dt15Requisito: evidencia(
    "lirpfDt15",
    R.ley26de2014,
    "contrato-previo",
    "1. Podrán aplicar la deducción por alquiler de la vivienda habitual en los términos previstos en el apartado 2 de esta disposición, los contribuyentes que hubieran celebrado un contrato de arrendamiento con anterioridad a 1 de enero de 2015 por el que hubieran satisfecho, con anterioridad a dicha fecha, cantidades por el alquiler de su vivienda habitual."
  ),
  dt15DerechoPrevio: evidencia(
    "lirpfDt15",
    R.ley26de2014,
    "derecho-previo",
    "En todo caso, resultará necesario que el contribuyente hubiera tenido derecho a la deducción por alquiler de la vivienda habitual en relación con las cantidades satisfechas por el alquiler de dicha vivienda en un período impositivo devengado con anterioridad a 1 de enero de 2015."
  ),
  dt15Remision: evidencia(
    "lirpfDt15",
    R.ley26de2014,
    "remision-2014",
    "2. La deducción por alquiler de la vivienda habitual se aplicará conforme a lo dispuesto en los artículos 67.1, 68.7 y 77.1 de la Ley del Impuesto, en su redacción en vigor a 31 de diciembre de 2014."
  ),
  dt15Incompatibilidad: evidencia(
    "lirpfDt15",
    R.rdl29de2026,
    "incompatible-68-6",
    "3. Lo dispuesto en esta disposición no resultará de aplicación cuando el contribuyente hubiera aplicado la deducción prevista en el artículo 68.6 de esta ley por esa misma vivienda en el mismo período impositivo."
  ),
  articulo686: evidencia(
    "lirpfArt68",
    R.rdl29de2026,
    "alquiler-2026-porcentaje",
    "Los contribuyentes cuya base imponible sea inferior a 33.007,20 euros anuales podrán deducirse el 10 por ciento de las cantidades satisfechas en el período impositivo por el alquiler de su vivienda habitual."
  ),
  articulo686BaseFija: evidencia(
    "lirpfArt68",
    R.rdl29de2026,
    "alquiler-2026-base-a",
    "a) cuando la base imponible sea igual o inferior a 23.007,20 euros anuales: 11.630 euros anuales,"
  ),
  articulo686BaseDecreciente: evidencia(
    "lirpfArt68",
    R.rdl29de2026,
    "alquiler-2026-base-b",
    "b) cuando la base imponible esté comprendida entre 23.007,20 y 33.007,20 euros anuales: 11.630 euros menos el resultado de multiplicar 1,163 por la diferencia entre la base imponible y 23.007,20 euros anuales."
  ),
  articulo686OtraVivienda: evidencia(
    "lirpfArt68",
    R.rdl29de2026,
    "alquiler-2026-otra-vivienda",
    "Para la aplicación de la deducción será necesario que, durante al menos la mitad del periodo impositivo, ni el contribuyente ni ninguno de los miembros de su unidad familiar sean titulares, de manera individual o conjuntamente, de la totalidad del pleno dominio o de un derecho real de uso o disfrute constituido sobre otra vivienda distante a menos de cincuenta kilómetros de la vivienda arrendada, salvo que exista una resolución administrativa o judicial que les impida su uso como residencia."
  ),
  articulo686Efectos: evidencia(
    "rdl29de2026",
    null,
    "efectos-articulo-6-segundo",
    "Segundo. Con efectos desde la entrada en vigor de este real decreto-ley, se introducen las siguientes modificaciones en la Ley 35/2006"
  ),
  articulo686EntradaEnVigor: evidencia(
    "rdl29de2026",
    null,
    "entrada-en-vigor",
    "1. Este real decreto-ley entrará en vigor el día siguiente al de su publicación en el «Boletín Oficial del Estado», salvo que alguna de sus disposiciones establezca otra cosa."
  ),
} as const

// ---------------------------------------------------------------------------
// Donativos y otras aportaciones: art. 68.3, art. 69.1 y Ley 49/2002.

const donativos68b = (redaccion: Redaccion) =>
  evidencia(
    "lirpfArt68",
    redaccion,
    "donativos-fundaciones",
    "b) El 10 por ciento de las cantidades donadas a las fundaciones legalmente reconocidas que rindan cuentas al órgano del protectorado correspondiente, así como a las asociaciones declaradas de utilidad pública, no comprendidas en el párrafo anterior."
  )

const donativos68c = (redaccion: Redaccion) =>
  evidencia(
    "lirpfArt68",
    redaccion,
    "donativos-partidos",
    "c) El 20 por ciento de las cuotas de afiliación y las aportaciones a Partidos Políticos, Federaciones, Coaliciones o Agrupaciones de Electores. La base máxima de esta deducción será de 600 euros anuales"
  )

const limite69 = (redaccion: Redaccion) =>
  evidencia(
    "lirpfArt69",
    redaccion,
    "limite-10",
    "1. La base de las deducciones a que se refieren los apartados 3 y 5 del artículo 68 de esta Ley, no podrá exceder para cada una de ellas del 10 por ciento de la base liquidable del contribuyente."
  )

export const donativos = {
  fundaciones2012: donativos68b(R.rdl20de2011),
  fundaciones2013: donativos68b(R.ley14de2013),
  fundaciones2015: donativos68b(R.ley26de2014),
  fundaciones2018: donativos68b(R.ley6de2018),
  fundaciones2023: donativos68b(R.ley28de2022),
  fundaciones2026: donativos68b(R.rdl29de2026),
  partidos2015: donativos68c(R.ley26de2014),
  partidos2018: donativos68c(R.ley6de2018),
  partidos2023: donativos68c(R.ley28de2022),
  partidos2026: donativos68c(R.rdl29de2026),
  partidosDesde2015: evidencia(
    "lirpfArt68",
    R.ley26de2014,
    "apartado-3-modificado",
    "Se modifican los apartados 1.1, 2, 3 y 4.3.h) y se suprimen los apartados 6 y 7 por el art. 1.44 a 48 de la Ley 26/2014, de 27 de noviembre."
  ),
  limite2012: limite69(R.lirpfOriginal),
  limite2013: limite69(R.ley14de2013),
  ley49Porcentaje2012: evidencia(
    "ley49Art19",
    R.ley49Original,
    "porcentaje-unico",
    "1. Los contribuyentes del Impuesto sobre la Renta de las Personas Físicas tendrán derecho a deducir de la cuota íntegra el 25 por 100 de la base de la deducción determinada según lo dispuesto en el artículo 18."
  ),
  ley49Escala2015: evidencia(
    "ley49Art19",
    R.ley27de2014,
    "escala",
    "Base de deducción Importe hasta Porcentaje de deducción 150 euros 75 Resto base de deducción 30"
  ),
  ley49Plurianual2015: evidencia(
    "ley49Art19",
    R.ley27de2014,
    "plurianual",
    "el porcentaje de deducción aplicable a la base de la deducción en favor de esa misma entidad que exceda de 150 euros, será el 35 por ciento."
  ),
  ley49Transitoria2015: evidencia(
    "ley49Dt5",
    R.ley27de2014,
    "porcentajes-2015",
    "Durante el período impositivo 2015 el porcentaje de deducción para bases de deducción de hasta 150 euros a que se refiere el apartado 1 del artículo 19 de esta Ley, será del 50 por ciento, y el aplicable al resto de la base de la deducción, el 27,5 por ciento. Cuando resulte de aplicación lo dispuesto en el último párrafo de dicho apartado, el porcentaje de deducción a aplicar será el 32,5 por ciento."
  ),
  ley49Escala2020: evidencia(
    "ley49Art19",
    R.rdl17de2020,
    "escala",
    "Base de deducción Importe hasta Porcentaje de deducción 150 euros. 80 Resto base de deducción. 35"
  ),
  ley49Plurianual2020: evidencia(
    "ley49Art19",
    R.rdl17de2020,
    "plurianual",
    "el porcentaje de deducción aplicable a la base de la deducción en favor de esa misma entidad que exceda de 150 euros, será el 40 por ciento."
  ),
  ley49Efectos2020: evidencia(
    "ley49Art19",
    R.rdl17de2020,
    "efectos-2020",
    "Se modifica, con efectos de 1 de enero de 2020, el apartado 1 por la disposición final 2 del Real Decreto-ley 17/2020, de 5 de mayo."
  ),
  ley49Escala2021: evidencia(
    "ley49Art19",
    R.ley14de2021,
    "escala",
    "Base de deducción Importe hasta Porcentaje de deducción 150 euros. 80 Resto base de deducción. 35"
  ),
  ley49Plurianual2021: evidencia(
    "ley49Art19",
    R.ley14de2021,
    "plurianual",
    "el porcentaje de deducción aplicable a la base de la deducción en favor de esa misma entidad que exceda de 150 euros, será el 40 por ciento."
  ),
  ley49Escala2024: evidencia(
    "ley49Art19",
    R.rdl6de2023,
    "escala",
    "Base de deducción Importe hasta Porcentaje de deducción 250 euros. 80 Resto base de deducción. 40"
  ),
  ley49Plurianual2024: evidencia(
    "ley49Art19",
    R.rdl6de2023,
    "plurianual",
    "el porcentaje de deducción aplicable a la base de la deducción en favor de esa misma entidad que exceda de 250 euros, será el 45 por ciento."
  ),
  ley49ActividadesPrioritarias: evidencia(
    "ley49Art22",
    R.ley49Original,
    "elevacion-cinco-puntos",
    "la Ley de Presupuestos Generales del Estado podrá elevar en cinco puntos porcentuales, como máximo, los porcentajes y límites de las deducciones establecidas en los artículos 19, 20 y 21 de esta Ley."
  ),
} as const

// ---------------------------------------------------------------------------
// Inversión en empresas de nueva o reciente creación: art. 68.1 desde 2013.

const empresasPorcentaje = (redaccion: Redaccion, porcentaje: string) =>
  evidencia(
    "lirpfArt68",
    redaccion,
    "empresas-porcentaje",
    `1.º Los contribuyentes podrán deducirse el ${porcentaje} por ciento de las cantidades satisfechas en el período de que se trate por la suscripción de acciones o participaciones en empresas de nueva o reciente creación`
  )

const empresasBase = (redaccion: Redaccion, base: string) =>
  evidencia(
    "lirpfArt68",
    redaccion,
    "empresas-base",
    `La base máxima de deducción será de ${base} euros anuales y estará formada por el valor de adquisición de las acciones o participaciones suscritas.`
  )

export const empresas = {
  alta2013: evidencia(
    "lirpfArt68",
    R.ley14de2013,
    "apartado-1-anadido",
    "Se añade el apartado 1 y se modifica el apartado 2 por el art. 27.4 y 5 de la Ley 14/2013, de 27 de septiembre."
  ),
  entradaEnVigor2013: evidencia(
    "ley14de2013Df13",
    R.ley14de2013,
    "entrada-en-vigor",
    "Esta Ley entrará en vigor al día siguiente al de su publicación en el «Boletín Oficial del Estado»."
  ),
  porcentaje2013: empresasPorcentaje(R.ley14de2013, "20"),
  base2013: empresasBase(R.ley14de2013, "50.000"),
  porcentaje2015: empresasPorcentaje(R.ley26de2014, "20"),
  base2015: empresasBase(R.ley26de2014, "50.000"),
  efectos2018: evidencia(
    "ley6de2018Art66",
    R.ley6de2018,
    "efectos-2018",
    "Con efectos desde 1 de enero de 2018 y vigencia indefinida, se modifica el número 1.º del apartado 1 del artículo 68"
  ),
  porcentaje2018: empresasPorcentaje(R.ley6de2018, "30"),
  base2018: empresasBase(R.ley6de2018, "60.000"),
  efectos2023: evidencia(
    "lirpfArt68",
    R.ley28de2022,
    "efectos-2023",
    "Se modifica el apartado 1, con efectos de 1 de enero de 2023, por la disposición final 3.4 de la Ley 28/2022, de 21 de diciembre."
  ),
  porcentaje2023: empresasPorcentaje(R.ley28de2022, "50"),
  base2023: empresasBase(R.ley28de2022, "100.000"),
  porcentaje2026: empresasPorcentaje(R.rdl29de2026, "50"),
  base2026: empresasBase(R.rdl29de2026, "100.000"),
} as const

// ---------------------------------------------------------------------------
// Obras de mejora de la eficiencia energética de viviendas: DA 50.ª.

const plazoDa50 = (redaccion: Redaccion, apartado: "1" | "2", hasta: string) =>
  evidencia(
    "lirpfDa50",
    redaccion,
    `apartado-${apartado}-plazo`,
    apartado === "1"
      ? `hasta el 31 de diciembre de ${hasta} por las obras realizadas durante dicho período para la reducción de la demanda de calefacción y refrigeración`
      : `hasta el 31 de diciembre de ${hasta} por las obras realizadas durante dicho período para la mejora en el consumo de energía primaria no renovable`
  )

const periodosDa50 = (redaccion: Redaccion, periodos: string) =>
  evidencia(
    "lirpfDa50",
    redaccion,
    "apartado-3-periodos",
    `La deducción se practicará en los períodos impositivos ${periodos} en relación con las cantidades satisfechas en cada uno de ellos`
  )

const ordenDa50 = (redaccion: Redaccion, apartados: string) =>
  evidencia(
    "lirpfDa50",
    redaccion,
    "orden",
    `6. El importe de estas deducciones se restará de la cuota íntegra estatal después de las deducciones previstas en los apartados ${apartados} del artículo 68 de esta ley.`
  )

export const eficiencia = {
  porcentajeDemanda: evidencia(
    "lirpfDa50",
    R.rdl19de2021,
    "apartado-1-porcentaje",
    "1. Los contribuyentes podrán deducirse el 20 por ciento de las cantidades satisfechas desde la entrada en vigor del Real Decreto-ley 19/2021"
  ),
  baseDemanda: evidencia(
    "lirpfDa50",
    R.rdl19de2021,
    "apartado-1-base",
    "La base máxima anual de esta deducción será de 5.000 euros anuales. 2. Los contribuyentes podrán deducirse el 40 por ciento"
  ),
  baseConsumo: evidencia(
    "lirpfDa50",
    R.rdl19de2021,
    "apartado-2-base",
    "La base máxima anual de esta deducción será de 7.500 euros anuales."
  ),
  origenRehabilitacion: evidencia(
    "lirpfDa50",
    R.rdl19de2021,
    "apartado-3-origen",
    "3. Los contribuyentes propietarios de viviendas ubicadas en edificios de uso predominante residencial en el que se hayan llevado a cabo desde la entrada en vigor del Real Decreto-ley 19/2021, de 5 de octubre, de medidas urgentes para impulsar la actividad de rehabilitación edificatoria en el contexto del Plan de Recuperación, Transformación y Resiliencia, hasta el 31 de diciembre de 2023 obras de rehabilitación energética, podrán deducirse el 60 por ciento de las cantidades satisfechas durante dicho período por tales obras."
  ),
  porcentajeRehabilitacion: evidencia(
    "lirpfDa50",
    R.rdl19de2021,
    "apartado-3-porcentaje",
    "podrán deducirse el 60 por ciento de las cantidades satisfechas durante dicho período por tales obras."
  ),
  arrastreRehabilitacion: evidencia(
    "lirpfDa50",
    R.rdl19de2021,
    "apartado-3-arrastre",
    "La base máxima anual de esta deducción será de 5.000 euros anuales. Las cantidades satisfechas no deducidas por exceder de la base máxima anual de deducción podrán deducirse, con el mismo límite, en los cuatro ejercicios siguientes, sin que en ningún caso la base acumulada de la deducción pueda exceder de 15.000 euros."
  ),
  plazo1Hasta2022: plazoDa50(R.rdl19de2021, "1", "2022"),
  plazo2Hasta2022: plazoDa50(R.rdl19de2021, "2", "2022"),
  plazo1Hasta2023: plazoDa50(R.rdl18de2022, "1", "2023"),
  plazo2Hasta2023: plazoDa50(R.rdl18de2022, "2", "2023"),
  plazo1Hasta2024: plazoDa50(R.rdl8de2023, "1", "2024"),
  plazo2Hasta2024: plazoDa50(R.rdl8de2023, "2", "2024"),
  plazo1Hasta2026: plazoDa50(R.rdl7de2026, "1", "2026"),
  plazo2Hasta2026: plazoDa50(R.rdl7de2026, "2", "2026"),
  periodos2023: periodosDa50(R.rdl19de2021, "2021, 2022 y 2023"),
  periodos2024: periodosDa50(R.rdl18de2022, "2021, 2022, 2023 y 2024"),
  periodos2025: periodosDa50(R.rdl8de2023, "2021, 2022, 2023, 2024 y 2025"),
  periodos2027: periodosDa50(
    R.rdl7de2026,
    "2021, 2022, 2023, 2024, 2025, 2026 y 2027"
  ),
  prorroga2025: evidencia(
    "lirpfDa50",
    R.rdl7de2026,
    "prorroga-rdl-7-2026",
    "Se modifica, con efectos desde el 1 de enero de 2025, por el art. 36.1 del Real Decreto-ley 7/2026, de 20 de marzo."
  ),
  orden2021: ordenDa50(R.rdl19de2021, "1, 2, 3, 4, y 5"),
  orden2026: ordenDa50(R.rdl29de2026, "1, 2, 3, 4, 5 y 6"),
} as const

// ---------------------------------------------------------------------------
// Vehículos eléctricos enchufables y puntos de recarga: DA 58.ª.

const RDL_5_2023 =
  "Real Decreto-ley 5/2023, de 28 de junio, por el que se adoptan y prorrogan determinadas medidas de respuesta a las consecuencias económicas y sociales de la Guerra de Ucrania, de apoyo a la reconstrucción de la isla de La Palma y a otras situaciones de vulnerabilidad; de transposición de Directivas de la Unión Europea en materia de modificaciones estructurales de sociedades mercantiles y conciliación de la vida familiar y la vida profesional de los progenitores y los cuidadores; y de ejecución y cumplimiento del Derecho de la Unión Europea"

const plazoVehiculo = (redaccion: Redaccion, hasta: string) =>
  evidencia(
    "lirpfDa58",
    redaccion,
    "vehiculo-plazo",
    `a) Cuando el vehículo se adquiera desde la entrada en vigor del ${RDL_5_2023}, hasta el 31 de diciembre de ${hasta}. En este caso, la deducción se practicará en el periodo impositivo en el que el vehículo sea matriculado.`
  )

const plazoRecarga = (redaccion: Redaccion, hasta: string) =>
  evidencia(
    "lirpfDa58",
    redaccion,
    "recarga-plazo",
    `La deducción se practicará en el periodo impositivo en el que finalice la instalación, que no podrá ser posterior a ${hasta}`
  )

const ordenDa58 = (redaccion: Redaccion, apartados: string) =>
  evidencia(
    "lirpfDa58",
    redaccion,
    "orden",
    `5. El importe de estas deducciones se restará de la cuota íntegra estatal después de las deducciones previstas en los apartados ${apartados} del artículo 68 de esta ley.`
  )

export const vehiculos = {
  porcentajeVehiculo: evidencia(
    "lirpfDa58",
    R.rdl5de2023,
    "vehiculo-porcentaje",
    "1. Los contribuyentes podrán deducir el 15 por ciento del valor de adquisición de un vehículo eléctrico nuevo, en cualquiera de las siguientes circunstancias:"
  ),
  pagoACuenta: evidencia(
    "lirpfDa58",
    R.rdl5de2023,
    "vehiculo-pago-a-cuenta",
    "una cantidad a cuenta para la futura adquisición del vehículo que represente, al menos, el 25 por ciento del valor de adquisición del mismo. En este caso, la deducción se practicará en el periodo impositivo en el que se abone tal cantidad"
  ),
  baseVehiculo: evidencia(
    "lirpfDa58",
    R.rdl5de2023,
    "vehiculo-base",
    "En ambos casos, la base máxima de la deducción será 20.000 euros y estará constituida por el valor de adquisición del vehículo"
  ),
  porcentajeRecarga: evidencia(
    "lirpfDa58",
    R.rdl5de2023,
    "recarga-porcentaje",
    "3. Los contribuyentes podrán deducir el 15 por ciento de las cantidades satisfechas desde la entrada en vigor del Real Decreto-ley 5/2023"
  ),
  baseRecarga: evidencia(
    "lirpfDa58",
    R.rdl5de2023,
    "recarga-base",
    "La base máxima anual de esta deducción será de 4.000 euros anuales"
  ),
  vehiculoHasta2024: plazoVehiculo(R.rdl5de2023, "2024"),
  vehiculoHasta2025: plazoVehiculo(R.rdl3de2025, "2025"),
  vehiculoHasta2026: plazoVehiculo(R.rdl7de2026, "2026"),
  recargaHasta2024: plazoRecarga(R.rdl5de2023, "2024"),
  recargaHasta2025: plazoRecarga(R.rdl3de2025, "2025"),
  recargaHasta2026: plazoRecarga(R.rdl7de2026, "2026"),
  prorroga2025: evidencia(
    "lirpfDa58",
    R.rdl3de2025,
    "prorroga-rdl-3-2025",
    "Se modifica, con efectos desde 1 de enero de 2025, por la disposición final 1 del Real Decreto-ley 3/2025, de 1 de abril."
  ),
  prorroga2026: evidencia(
    "lirpfDa58",
    R.rdl7de2026,
    "prorroga-rdl-7-2026",
    "Se modifica, con efectos desde el 1 de enero de 2026, por el art. 36.2 del Real Decreto-ley 7/2026, de 20 de marzo."
  ),
  orden2023: ordenDa58(R.rdl5de2023, "1, 2, 3, 4, y 5"),
  orden2026: ordenDa58(R.rdl29de2026, "1, 2, 3, 4, 5 y 6"),
} as const

// Deducciones del art. 68.2 (inversión empresarial), 68.5 (patrimonio histórico),
// 68.6 (cuenta ahorro-empresa 2012-2014) y art. 70 (comprobación patrimonial).
export const otrasEstatales = {
  inversionEmpresarial: evidencia(
    "lirpfArt68",
    R.lirpfOriginal,
    "apartado-2-inversion-empresarial",
    "2. Deducciones en actividades económicas. A los contribuyentes por este Impuesto que ejerzan actividades económicas les serán de aplicación los incentivos y estímulos a la inversión empresarial establecidos o que se establezcan en la normativa del Impuesto sobre Sociedades"
  ),
  limiteInversionEmpresarial: evidencia(
    "lirpfArt69",
    R.lirpfOriginal,
    "apartado-2-limite-empresarial",
    "2. Los límites de la deducción a que se refiere el apartado 2 del artículo 68 de esta Ley serán los que establezca la normativa del Impuesto sobre Sociedades para los incentivos y estímulos a la inversión empresarial, aplicándose sobre la cuota que resulte de minorar la suma de las cuotas íntegras, estatal y autonómica o complementaria en el importe total de las deducciones por inversión en vivienda habitual y por actuaciones para la protección y difusión del Patrimonio Histórico Español"
  ),
  patrimonioHistorico: evidencia(
    "lirpfArt68",
    R.lirpfOriginal,
    "apartado-5-patrimonio-historico",
    "5. Deducción por actuaciones para la protección y difusión del Patrimonio Histórico Español y de las ciudades, conjuntos y bienes declarados Patrimonio Mundial. Los contribuyentes tendrán derecho a una deducción en la cuota del 15 por ciento del importe de las inversiones o gastos que realicen"
  ),
  limitePatrimonioHistorico: evidencia(
    "lirpfArt69",
    R.lirpfOriginal,
    "apartado-1-patrimonio-historico",
    "1. La base de las deducciones a que se refieren los apartados 3 y 5 del artículo 68 de esta Ley no podrá exceder, para cada una de ellas, del 10 por ciento de la base liquidable del contribuyente."
  ),
  cuentaAhorroEmpresa: evidencia(
    "lirpfArt68",
    R.lirpfOriginal,
    "apartado-6-cuenta-ahorro-empresa",
    "6. Deducción por cuenta ahorro-empresa. Los contribuyentes podrán aplicar una deducción por las cantidades que se depositen en entidades de crédito, en cuentas separadas de cualquier otro tipo de imposición, destinadas a la constitución de una sociedad Nueva Empresa... La base máxima de esta deducción será de 9.000 euros anuales... El porcentaje de deducción aplicable sobre la base de deducción a que se refiere el párrafo anterior será el 15 por ciento."
  ),
  supresionCuentaAhorroEmpresa: evidencia(
    "lirpfArt68",
    R.ley26de2014,
    "apartado-6-suprimido-2015",
    "Se suprime el apartado 6 del artículo 68 por la Ley 26/2014, con efectos desde 1 de enero de 2015."
  ),
  comprobacionPatrimonial: evidencia(
    "lirpfArt70",
    R.lirpfOriginal,
    "apartado-1-comprobacion-patrimonial",
    "1. La aplicación de la deducción por inversión en vivienda habitual y de la deducción por cuenta ahorro-empresa requerirá que el importe comprobado del patrimonio del contribuyente al finalizar el período de la imposición exceda del valor que arrojase su comprobación al comienzo del mismo al menos en la cuantía de las inversiones realizadas, sin computar los intereses y demás gastos de financiación."
  ),
} as const

// Deducción por autoconsumo renovable (DA 62.ª, 2026): vigente con reserva en base conjunta.
export const autoconsumo2026 = evidencia(
  "lirpfDa62",
  R.rdl7de2026,
  "vigente-2026",
  "1. Los contribuyentes podrán deducirse el 10 por ciento de las cantidades satisfechas desde el 1 de enero hasta el 31 de diciembre de 2026 para la instalación durante dicho período en un inmueble de su propiedad de sistemas destinados al autoconsumo de energía eléctrica"
)

/** Todas las evidencias, para cotejar sus literales con las capturas. */
export const TODAS_LAS_EVIDENCIAS: ReadonlyArray<EvidenciaBoe> = [
  ...Object.values(reparto),
  ...Object.values(vivienda),
  ...Object.values(alquiler),
  ...Object.values(donativos),
  ...Object.values(empresas),
  ...Object.values(eficiencia),
  ...Object.values(vehiculos),
  ...Object.values(otrasEstatales),
  autoconsumo2026,
]
