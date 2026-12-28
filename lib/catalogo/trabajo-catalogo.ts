// Reglas, ediciones, evidencias y aplicaciones del componente «trabajo»
// (arts. 19 y 20 LIRPF, DA 47.ª 2018, DT 6.ª 2015 y arts. 10 y 11 RIRPF)
// para los ejercicios 2012–2026 en todas las residencias de régimen común.
// Fuente única que consume tanto la ingesta del catálogo C1 como la resolución
// de normativa del rendimiento del trabajo.
import type {
  Aplicacion,
  AplicacionId,
  DecimalCanonico,
  Edicion,
  Evidencia,
  EvidenciaId,
  FechaCivil,
  GastosTrabajoCatalogo,
  ReduccionPorTramosCatalogo,
  ReglaId,
  ReglaTrabajo,
  Sha256,
} from "./esquema"
import { residencias as todasLasResidencias } from "./esquema"

const LIRPF = "BOE-A-2006-20764"
const RIRPF = "BOE-A-2007-6820"
const LEY_39_2010 = "BOE-A-2010-19703"
const LEY_26_2014 = "BOE-A-2014-12327"
const RD_633_2015 = "BOE-A-2015-7770"
const LEY_6_2018 = "BOE-A-2018-9268"
const LEY_31_2022 = "BOE-A-2022-22128"
const RDL_4_2024 = "BOE-A-2024-12944"

const BOE_API =
  "https://www.boe.es/datosabiertos/api/legislacion-consolidada/id"

const AUTOR_TRABAJO = "Catálogo normativo · BOE consolidado"
const FECHA_ADJUDICACION = "2026-11-29" as FechaCivil

const sha = (hex: string) => hex as Sha256
const dec = (valor: string) => valor as DecimalCanonico
const fecha = (iso: string) => iso as FechaCivil
const evId = (id: string) => id as EvidenciaId
const regId = (id: string) => id as ReglaId
const appId = (id: string) => id as AplicacionId

// Huellas de los bloques consolidados verificados en la API del BOE al corte
// 2026-11-29 (idénticas el 19-12-2026).
const SHA_A19 = sha(
  "f09f8fa4e575527c9280bffdf36f0c92b2ce3b92a3f278417a028c096d637718"
)
const SHA_A20 = sha(
  "469a1c780c6b8e30c55add1492312990309a6d133f17a2aa0bfa408a22bfb296"
)
const SHA_DA = sha(
  "5e58f0192cced04b8901a17d970f51980f45c155acfa4388c03299d3c7f3c907"
)
const SHA_DT_SEXTA = sha(
  "911acf428f988ed4ac1538e2e7bd64a043988d3daf70bbf9bb384a2b4f5e8ba6"
)
const SHA_RIRPF_A10 = sha(
  "deaeb99550fbf10c5946ea34cf63db6ac50ccc12005169f7c1c8e27d7e4b7deb"
)
const SHA_RIRPF_A11 = sha(
  "c37305080501a1f968c27c36d0c00171191a1400139c6b524fb2df5e7e3d949c"
)

const edicionBloque = (
  documentoSha256: Sha256,
  norma: string,
  bloque: string
): Edicion => ({
  documentoSha256,
  autoridad: "BOE",
  funcion: "consolidacion",
  idOficial: norma,
  soporte: "xml",
  url: `${BOE_API}/${norma}/texto/bloque/${bloque}`,
})

const EDICIONES_TRABAJO: ReadonlyArray<Edicion> = [
  edicionBloque(SHA_A19, LIRPF, "a19"),
  edicionBloque(SHA_A20, LIRPF, "a20"),
  edicionBloque(SHA_DA, LIRPF, "da"),
  edicionBloque(SHA_DT_SEXTA, LIRPF, "dtsexta"),
  edicionBloque(SHA_RIRPF_A10, RIRPF, "a10"),
  edicionBloque(SHA_RIRPF_A11, RIRPF, "a11"),
]

const evidenciaBloque = ({
  id,
  documentoSha256,
  norma,
  bloque,
  redaccion,
  fechaVigencia,
  parrafo,
  literal,
  propiedad = "lectura-literal",
}: {
  readonly id: string
  readonly documentoSha256: Sha256
  readonly norma: string
  readonly bloque: string
  readonly redaccion: string
  readonly fechaVigencia: string
  readonly parrafo: string
  readonly literal: string
  readonly propiedad?: Evidencia["propiedad"]
}): Evidencia => ({
  id: evId(id),
  documentoSha256,
  localizador: {
    _tag: "Bloque",
    norma,
    bloque,
    redaccion,
    fechaVigencia: fecha(fechaVigencia),
    tabla: null,
    fila: null,
    parrafo,
  },
  literal,
  propiedad,
  facsimil: null,
})

const EV_A19_BASE = evidenciaBloque({
  id: "trabajo/BOE-A-2006-20764/a19/2007",
  documentoSha256: SHA_A19,
  norma: LIRPF,
  bloque: "a19",
  redaccion: LIRPF,
  fechaVigencia: "2007-01-01",
  parrafo: "art. 19.2 a)–e)",
  literal:
    "2. Tendrán la consideración de gastos deducibles exclusivamente los siguientes: a) cotizaciones; b) derechos pasivos; c) colegios de huérfanos; d) sindicatos y colegios profesionales obligatorios; e) defensa jurídica con el límite de 300 euros anuales.",
})

const EV_A19_F = evidenciaBloque({
  id: "trabajo/BOE-A-2006-20764/a19/2015",
  documentoSha256: SHA_A19,
  norma: LIRPF,
  bloque: "a19",
  redaccion: LEY_26_2014,
  fechaVigencia: "2015-01-01",
  parrafo: "art. 19.2 f)",
  literal:
    "f) En concepto de otros gastos distintos de los anteriores, 2.000 euros anuales. Incremento por movilidad geográfica de 2.000 euros anuales y por discapacidad de trabajador activo de 3.500 euros o 7.750 euros anuales.",
})

const EV_RIRPF_A10 = evidenciaBloque({
  id: "trabajo/BOE-A-2007-6820/a10/2007",
  documentoSha256: SHA_RIRPF_A10,
  norma: RIRPF,
  bloque: "a10",
  redaccion: RIRPF,
  fechaVigencia: "2007-04-01",
  parrafo: "art. 10",
  literal:
    "colegiación tenga carácter obligatorio para el desempeño del trabajo, en la parte que corresponda a los fines esenciales de estas instituciones, con el límite de 500 euros anuales.",
})

const EV_RIRPF_A11 = evidenciaBloque({
  id: "trabajo/BOE-A-2007-6820/a11/2015",
  documentoSha256: SHA_RIRPF_A11,
  norma: RIRPF,
  bloque: "a11",
  redaccion: RD_633_2015,
  fechaVigencia: "2015-07-12",
  parrafo: "art. 11.2",
  literal:
    "A efectos de la aplicación del límite previsto en el último párrafo de la letra f) del artículo 19.2 de la Ley del Impuesto, el incremento del gasto deducible se atribuirá exclusivamente a los rendimientos íntegros del trabajo señalados en primer lugar.",
})

const EV_A20_2010 = evidenciaBloque({
  id: "trabajo/BOE-A-2006-20764/a20/2011",
  documentoSha256: SHA_A20,
  norma: LIRPF,
  bloque: "a20",
  redaccion: LEY_39_2010,
  fechaVigencia: "2011-01-12",
  parrafo: "art. 20.1–4",
  literal:
    "a) ≤ 9.180 euros: 4.080 euros; b) entre 9.180,01 y 13.260 euros: 4.080 − 0,35 × (r − 9.180); c) > 13.260 euros o rentas distintas > 6.500 euros: 2.652 euros. Incremento 100 % prolongación/movilidad y discapacidad activa 3.264 / 7.242 euros.",
})

const EV_A20_2015 = evidenciaBloque({
  id: "trabajo/BOE-A-2006-20764/a20/2015",
  documentoSha256: SHA_A20,
  norma: LIRPF,
  bloque: "a20",
  redaccion: LEY_26_2014,
  fechaVigencia: "2015-01-01",
  parrafo: "art. 20",
  literal:
    "Rendimientos netos del trabajo inferiores a 14.450 euros sin otras rentas superiores a 6.500 euros: ≤ 11.250 euros, 3.700 euros; entre 11.250 y 14.450 euros, 3.700 − 1,15625 × (r − 11.250).",
})

const EV_DT_SEXTA = evidenciaBloque({
  id: "trabajo/BOE-A-2006-20764/dtsexta/2015",
  documentoSha256: SHA_DT_SEXTA,
  norma: LIRPF,
  bloque: "dtsexta",
  redaccion: LEY_26_2014,
  fechaVigencia: "2015-01-01",
  parrafo: "DT 6.ª",
  literal:
    "Régimen transitorio de movilidad geográfica en 2015 para contribuyentes con derecho en 2014 al incremento del art. 20.2.b LIRPF en redacción vigente a 31-12-2014.",
})

const EV_A20_2018 = evidenciaBloque({
  id: "trabajo/BOE-A-2006-20764/a20/2018",
  documentoSha256: SHA_A20,
  norma: LIRPF,
  bloque: "a20",
  redaccion: LEY_6_2018,
  fechaVigencia: "2018-07-05",
  parrafo: "art. 20",
  literal:
    "Rendimientos netos del trabajo inferiores a 16.825 euros sin otras rentas superiores a 6.500 euros: ≤ 13.115 euros, 5.565 euros; entre 13.115 y 16.825 euros, 5.565 − 1,5 × (r − 13.115).",
})

const EV_DA_47_2018 = evidenciaBloque({
  id: "trabajo/BOE-A-2006-20764/da/2018",
  documentoSha256: SHA_DA,
  norma: LIRPF,
  bloque: "da",
  redaccion: LEY_6_2018,
  fechaVigencia: "2018-07-05",
  parrafo: "DA 47.ª.1",
  literal:
    "En el período impositivo 2018: devengo anterior al 5-7-2018 aplica la normativa vigente a 31-12-2017; devengo desde el 5-7-2018 incrementa la reducción de 31-12-2017 en la mitad de la diferencia positiva con la normativa de 1-1-2019.",
})

const EV_A20_2023 = evidenciaBloque({
  id: "trabajo/BOE-A-2006-20764/a20/2023",
  documentoSha256: SHA_A20,
  norma: LIRPF,
  bloque: "a20",
  redaccion: LEY_31_2022,
  fechaVigencia: "2023-01-01",
  parrafo: "art. 20",
  literal:
    "Rendimientos netos del trabajo inferiores a 19.747,5 euros sin otras rentas superiores a 6.500 euros: ≤ 14.047,5 euros, 6.498 euros; entre 14.047,5 y 19.747,5 euros, 6.498 − 1,14 × (r − 14.047,5).",
})

const EV_A20_2024 = evidenciaBloque({
  id: "trabajo/BOE-A-2006-20764/a20/2024",
  documentoSha256: SHA_A20,
  norma: LIRPF,
  bloque: "a20",
  redaccion: RDL_4_2024,
  fechaVigencia: "2024-06-28",
  parrafo: "art. 20",
  literal:
    "Rendimientos netos del trabajo inferiores a 19.747,5 euros sin otras rentas superiores a 6.500 euros: ≤ 14.852 euros, 7.302 euros; > 14.852 y ≤ 17.673,52 euros, 7.302 − 1,75 × (r − 14.852); entre 17.673,52 y 19.747,5 euros, 2.364,34 − 1,14 × (r − 17.673,52).",
})

const EVIDENCIAS_TRABAJO: ReadonlyArray<Evidencia> = [
  EV_A19_BASE,
  EV_A19_F,
  EV_RIRPF_A10,
  EV_RIRPF_A11,
  EV_A20_2010,
  EV_A20_2015,
  EV_DT_SEXTA,
  EV_A20_2018,
  EV_DA_47_2018,
  EV_A20_2023,
  EV_A20_2024,
]

const GASTOS_2012_2014: GastosTrabajoCatalogo = {
  limiteColegioProfesional: dec("500"),
  limiteDefensaJuridica: dec("300"),
  otrosGastos: null,
}

const GASTOS_DESDE_2015: GastosTrabajoCatalogo = {
  limiteColegioProfesional: dec("500"),
  limiteDefensaJuridica: dec("300"),
  otrosGastos: {
    general: dec("2000"),
    movilidadGeografica: dec("2000"),
    discapacidad: dec("3500"),
    discapacidadConAyudaO65: dec("7750"),
  },
}

const RED_2015_2017: ReduccionPorTramosCatalogo = {
  limiteExcluyente: dec("14450"),
  maxima: dec("3700"),
  umbralOtrasRentas: dec("6500"),
  tramos: [
    { desde: dec("11250"), cuantia: dec("3700"), factor: dec("1.15625") },
  ],
}

const RED_2019_2022: ReduccionPorTramosCatalogo = {
  limiteExcluyente: dec("16825"),
  maxima: dec("5565"),
  umbralOtrasRentas: dec("6500"),
  tramos: [{ desde: dec("13115"), cuantia: dec("5565"), factor: dec("1.5") }],
}

const RED_2023: ReduccionPorTramosCatalogo = {
  limiteExcluyente: dec("19747.5"),
  maxima: dec("6498"),
  umbralOtrasRentas: dec("6500"),
  tramos: [
    { desde: dec("14047.5"), cuantia: dec("6498"), factor: dec("1.14") },
  ],
}

const RED_2024_2026: ReduccionPorTramosCatalogo = {
  limiteExcluyente: dec("19747.5"),
  maxima: dec("7302"),
  umbralOtrasRentas: dec("6500"),
  tramos: [
    { desde: dec("14852"), cuantia: dec("7302"), factor: dec("1.75") },
    { desde: dec("17673.52"), cuantia: dec("2364.34"), factor: dec("1.14") },
  ],
}

const REGLAS_TRABAJO: ReadonlyArray<ReglaTrabajo> = [
  {
    _tag: "Trabajo",
    id: regId("trabajo:2012-2014"),
    evidencias: [EV_A19_BASE.id, EV_RIRPF_A10.id, EV_A20_2010.id],
    gastos: GASTOS_2012_2014,
    reduccion: {
      _tag: "Ley39De2010",
      umbralInferior: dec("9180"),
      umbralSuperior: dec("13260"),
      maxima: dec("4080"),
      factor: dec("0.35"),
      minima: dec("2652"),
      umbralOtrasRentas: dec("6500"),
      discapacidad: dec("3264"),
      discapacidadConAyudaO65: dec("7242"),
    },
    movilidadTransitoria2015: false,
  },
  {
    _tag: "Trabajo",
    id: regId("trabajo:2015"),
    evidencias: [
      EV_A19_BASE.id,
      EV_A19_F.id,
      EV_RIRPF_A10.id,
      EV_RIRPF_A11.id,
      EV_A20_2015.id,
      EV_A20_2010.id,
      EV_DT_SEXTA.id,
    ],
    gastos: GASTOS_DESDE_2015,
    reduccion: { _tag: "PorTramos", ...RED_2015_2017 },
    movilidadTransitoria2015: true,
  },
  {
    _tag: "Trabajo",
    id: regId("trabajo:2016-2017"),
    evidencias: [
      EV_A19_BASE.id,
      EV_A19_F.id,
      EV_RIRPF_A10.id,
      EV_RIRPF_A11.id,
      EV_A20_2015.id,
    ],
    gastos: GASTOS_DESDE_2015,
    reduccion: { _tag: "PorTramos", ...RED_2015_2017 },
    movilidadTransitoria2015: false,
  },
  {
    _tag: "Trabajo",
    id: regId("trabajo:2018-transitoria"),
    evidencias: [
      EV_A19_BASE.id,
      EV_A19_F.id,
      EV_RIRPF_A10.id,
      EV_RIRPF_A11.id,
      EV_A20_2015.id,
      EV_A20_2018.id,
      EV_DA_47_2018.id,
    ],
    gastos: GASTOS_DESDE_2015,
    reduccion: {
      _tag: "Transitoria2018",
      anterior: RED_2015_2017,
      posterior: RED_2019_2022,
      entradaEnVigor: fecha("2018-07-05"),
    },
    movilidadTransitoria2015: false,
  },
  {
    _tag: "Trabajo",
    id: regId("trabajo:2019-2022"),
    evidencias: [
      EV_A19_BASE.id,
      EV_A19_F.id,
      EV_RIRPF_A10.id,
      EV_RIRPF_A11.id,
      EV_A20_2018.id,
    ],
    gastos: GASTOS_DESDE_2015,
    reduccion: { _tag: "PorTramos", ...RED_2019_2022 },
    movilidadTransitoria2015: false,
  },
  {
    _tag: "Trabajo",
    id: regId("trabajo:2023"),
    evidencias: [
      EV_A19_BASE.id,
      EV_A19_F.id,
      EV_RIRPF_A10.id,
      EV_RIRPF_A11.id,
      EV_A20_2023.id,
    ],
    gastos: GASTOS_DESDE_2015,
    reduccion: { _tag: "PorTramos", ...RED_2023 },
    movilidadTransitoria2015: false,
  },
  {
    _tag: "Trabajo",
    id: regId("trabajo:2024-2026"),
    evidencias: [
      EV_A19_BASE.id,
      EV_A19_F.id,
      EV_RIRPF_A10.id,
      EV_RIRPF_A11.id,
      EV_A20_2024.id,
    ],
    gastos: GASTOS_DESDE_2015,
    reduccion: { _tag: "PorTramos", ...RED_2024_2026 },
    movilidadTransitoria2015: false,
  },
]

const aplicacionTrabajo = ({
  id,
  regla,
  ejercicios,
  condiciones = [],
  evidencias,
  fundamento,
}: {
  readonly id: string
  readonly regla: string
  readonly ejercicios: readonly [number, ...Array<number>]
  readonly condiciones?: Aplicacion["condiciones"]
  readonly evidencias: ReadonlyArray<EvidenciaId>
  readonly fundamento: string
}): Aplicacion => ({
  id: appId(id),
  regla: regId(regla),
  componente: "trabajo",
  gravamen: "estatal",
  funcion: "base",
  residencias: [...todasLasResidencias],
  ejercicios,
  condiciones,
  evidencias,
  adjudicacion: {
    estado: "aprobada",
    autor: AUTOR_TRABAJO,
    fecha: FECHA_ADJUDICACION,
    fundamento,
  },
})

const APLICACIONES_TRABAJO: ReadonlyArray<Aplicacion> = [
  aplicacionTrabajo({
    id: "trabajo/estatal/base/todas/2012-2014",
    regla: "trabajo:2012-2014",
    ejercicios: [2012, 2013, 2014],
    evidencias: [EV_A19_BASE.id, EV_A20_2010.id],
    fundamento:
      "Arts. 19 y 20 LIRPF en redacción Ley 39/2010 (BOE-A-2010-19703), vigente del 1-1-2012 al 31-12-2014.",
  }),
  aplicacionTrabajo({
    id: "trabajo/estatal/base/todas/2015-2015",
    regla: "trabajo:2015",
    ejercicios: [2015],
    evidencias: [EV_A19_F.id, EV_A20_2015.id, EV_DT_SEXTA.id],
    fundamento:
      "Arts. 19.2.f y 20 LIRPF y DT 6.ª (Ley 26/2014, BOE-A-2014-12327), aplicables en 2015.",
  }),
  aplicacionTrabajo({
    id: "trabajo/estatal/base/todas/2016-2017",
    regla: "trabajo:2016-2017",
    ejercicios: [2016, 2017],
    evidencias: [EV_A19_F.id, EV_A20_2015.id],
    fundamento:
      "Arts. 19.2.f y 20 LIRPF (Ley 26/2014, BOE-A-2014-12327), aplicables en 2016 y 2017.",
  }),
  aplicacionTrabajo({
    id: "trabajo/estatal/base/todas/2018-2018#antes-2018-07-05",
    regla: "trabajo:2016-2017",
    ejercicios: [2018],
    condiciones: [{ _tag: "DevengoAntesDe", fecha: fecha("2018-07-05") }],
    evidencias: [EV_DA_47_2018.id, EV_A20_2015.id],
    fundamento:
      "DA 47.ª.1 LIRPF (Ley 6/2018, BOE-A-2018-9268): devengos anteriores al 5-7-2018 aplican la reducción vigente a 31-12-2017.",
  }),
  aplicacionTrabajo({
    id: "trabajo/estatal/base/todas/2018-2018#desde-2018-07-05",
    regla: "trabajo:2018-transitoria",
    ejercicios: [2018],
    condiciones: [{ _tag: "DevengoDesde", fecha: fecha("2018-07-05") }],
    evidencias: [EV_DA_47_2018.id, EV_A20_2015.id, EV_A20_2018.id],
    fundamento:
      "DA 47.ª.1 LIRPF (Ley 6/2018, BOE-A-2018-9268): devengos desde el 5-7-2018 incrementan la reducción de 31-12-2017 en la mitad de la diferencia positiva con la de 1-1-2019.",
  }),
  aplicacionTrabajo({
    id: "trabajo/estatal/base/todas/2019-2022",
    regla: "trabajo:2019-2022",
    ejercicios: [2019, 2020, 2021, 2022],
    evidencias: [EV_A19_F.id, EV_A20_2018.id],
    fundamento:
      "Arts. 19.2.f y 20 LIRPF en redacción Ley 6/2018 (BOE-A-2018-9268), vigente de 2019 a 2022.",
  }),
  aplicacionTrabajo({
    id: "trabajo/estatal/base/todas/2023-2023",
    regla: "trabajo:2023",
    ejercicios: [2023],
    evidencias: [EV_A19_F.id, EV_A20_2023.id],
    fundamento:
      "Art. 20 LIRPF en redacción Ley 31/2022 (BOE-A-2022-22128), vigente en 2023.",
  }),
  aplicacionTrabajo({
    id: "trabajo/estatal/base/todas/2024-2026",
    regla: "trabajo:2024-2026",
    ejercicios: [2024, 2025, 2026],
    evidencias: [EV_A19_F.id, EV_A20_2024.id],
    fundamento:
      "Art. 20 LIRPF en redacción Real Decreto-ley 4/2024 (BOE-A-2024-12944), con efectos desde 1-1-2024; 2026 provisional al corte 2026-11-29.",
  }),
]

export const entradasTrabajoCatalogo = (): {
  readonly ediciones: ReadonlyArray<Edicion>
  readonly evidencias: ReadonlyArray<Evidencia>
  readonly reglas: ReadonlyArray<ReglaTrabajo>
  readonly aplicaciones: ReadonlyArray<Aplicacion>
} => ({
  ediciones: EDICIONES_TRABAJO,
  evidencias: EVIDENCIAS_TRABAJO,
  reglas: REGLAS_TRABAJO,
  aplicaciones: APLICACIONES_TRABAJO,
})
